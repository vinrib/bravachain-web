import { test, expect, type Page } from "@playwright/test";

/**
 * Web 17 — Depósito desktop & mobile verification:
 * - Zero horizontal overflow at 360, 390, 430, 1440, 1920 px
 * - Generic mock values only (no real or design-example client data)
 * - Verifies interactive chip fill + Gerar PIX enablement
 */

const fixtures = {
  me: {
    id: "user-demo-1",
    email: "conta@exemplo.invalid",
    name: "Empresa Exemplo",
    kycStatus: "APPROVED",
  },
  kyc: { ready: true, localKycStatus: "APPROVED" },
  wallet: {
    userId: "user-demo-1",
    accounts: [{ id: "acc-brl-1", currency: "BRL", balance: 15200.5 }],
  },
  statement: {
    summary: { totalInbound: 2720, totalWithdrawn: 0 },
    transactions: [
      {
        id: "dep-1",
        kind: "PIX_DEPOSIT",
        type: "INBOUND",
        category: "DEPOSIT",
        status: "COMPLETED",
        description: "Depósito PIX",
        amountBrl: 750,
        createdAt: "2026-08-18T14:20:00.000Z",
      },
      {
        id: "dep-2",
        kind: "PIX_DEPOSIT",
        type: "INBOUND",
        category: "DEPOSIT",
        status: "PENDING",
        description: "Depósito PIX",
        amountBrl: 1250,
        createdAt: "2026-08-17T10:05:00.000Z",
      },
      {
        id: "dep-3",
        kind: "PIX_DEPOSIT",
        type: "INBOUND",
        category: "DEPOSIT",
        status: "EXPIRED",
        description: "Depósito PIX",
        amountBrl: 300,
        createdAt: "2026-08-15T09:15:00.000Z",
      },
      {
        id: "dep-4",
        kind: "PIX_DEPOSIT",
        type: "INBOUND",
        category: "DEPOSIT",
        status: "FAILED",
        description: "Depósito PIX",
        amountBrl: 420,
        createdAt: "2026-08-12T16:40:00.000Z",
      },
    ],
    pagination: { page: 1, limit: 50, total: 4, totalPages: 1 },
  },
};

async function mockBackend(page: Page) {
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({ json: { isAdmin: false, userId: "user-demo-1" } }),
  );
  await page.route("**/api/backend/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/backend", "");
    if (path === "/auth/me") return route.fulfill({ json: fixtures.me });
    if (path === "/kyc/status") return route.fulfill({ json: fixtures.kyc });
    if (path === "/v1/wallet") return route.fulfill({ json: fixtures.wallet });
    if (path.startsWith("/v1/statement")) return route.fulfill({ json: fixtures.statement });
    return route.fulfill({ json: {} });
  });
}

test.beforeEach(async ({ context }) => {
  await context.addCookies([
    { name: "bc_at", value: "mock-access-token", domain: "localhost", path: "/" },
    { name: "bc_rt", value: "mock-refresh-token", domain: "localhost", path: "/" },
  ]);
});

const overflowProbe = () => {
  const de = document.documentElement;
  const main = document.querySelector("main");
  const innerW = window.innerWidth;
  const offenders: string[] = [];

  for (const el of Array.from(document.querySelectorAll("body *"))) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > innerW + 0.5) {
      offenders.push(`${el.tagName}.${(el.getAttribute("class") || "").slice(0, 50)}`);
    }
  }

  return {
    scrollWidth: de.scrollWidth,
    clientWidth: de.clientWidth,
    docNoScroll: de.scrollWidth <= de.clientWidth,
    mainNoScroll: main ? main.scrollWidth <= main.clientWidth : true,
    offenders,
  };
};

for (const vp of [
  { width: 360, height: 844 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`Depósito has zero horizontal overflow at ${vp.width}px`, async ({ page }) => {
    await page.setViewportSize(vp);
    await mockBackend(page);
    await page.goto("/deposito", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Depósito", exact: true })).toBeVisible();
    await expect(page.getByText("Saldo creditado")).toBeVisible();

    const r = await page.evaluate(overflowProbe);
    expect(r.docNoScroll, `doc scrollWidth (${r.scrollWidth}) <= clientWidth (${r.clientWidth})`).toBe(true);
    expect(r.mainNoScroll, "<main> must not scroll horizontally").toBe(true);
    expect(r.offenders, "no element may exceed viewport width").toEqual([]);
  });
}

test("Depósito chip fills value and enables Gerar PIX", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackend(page);
  await page.goto("/deposito", { waitUntil: "networkidle" });

  const submit = page.getByRole("button", { name: "Gerar PIX" });
  await expect(submit).toBeDisabled();

  await page.getByRole("button", { name: "Preencher R$ 500,00" }).click();
  await expect(page.getByLabel("Quanto você quer depositar?")).toHaveValue("500,00");
  await expect(submit).toBeEnabled();
});
