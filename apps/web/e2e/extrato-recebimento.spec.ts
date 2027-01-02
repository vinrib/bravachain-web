import { test, expect, type Page } from "@playwright/test";

/**
 * Payment received from abroad: the row that opens in the Extrato and its
 * receipt, on desktop and mobile, in both themes. Nothing may scroll sideways
 * nor be cut off. Every backend call is mocked at the browser. The Extrato needs
 * NEXT_PUBLIC_FEATURE_EXTRATO_V2=true in the environment of the web server.
 */

const WIRE = {
  id: "ckxyz0123456789abcdefghij",
  type: "INBOUND",
  kind: "WIRE_IN",
  category: "DEPOSIT",
  status: "COMPLETED",
  label: "Recebimento do exterior",
  description: "Recebimento do exterior",
  amountBrl: 55712.8,
  amountForeign: 10000,
  foreignCurrency: "USD",
  counterparty: null,
  createdAt: "2027-01-07T17:32:00.000Z",
  internalId: "BRV-20270107-0003",
  inbound: {
    foreignAmount: 10000,
    foreignCurrency: "USD",
    grossBrl: 57200,
    rate: 5.72,
    commissionBrl: 1487.2,
    commissionPercent: 0.025,
    commissionFixed: { amount: 10, currency: "USD" },
    netBrl: 55712.8,
    method: "WIRE",
  },
};
const STATEMENT = {
  summary: { totalInbound: 111425.6, totalWithdrawn: 1500 },
  transactions: [
    WIRE,
    { ...WIRE, id: "old", internalId: "BRV-20270105-0002", inbound: null },
    {
      ...WIRE,
      id: "pix",
      type: "WITHDRAWAL",
      kind: "PIX_WITHDRAWAL",
      category: "WITHDRAWAL",
      label: "Saque PIX",
      description: "Saque PIX",
      amountBrl: 1500,
      amountForeign: null,
      foreignCurrency: null,
      counterparty: "financeiro@empresa.com.br",
      internalId: "BRV-20270104-0001",
      inbound: null,
    },
  ],
  pagination: { page: 1, limit: 50, total: 3, totalPages: 1 },
};

async function open(page: Page, path: string, theme: string) {
  await page.context().addCookies([
    { name: "bc_at", value: "mock-access-token", domain: "localhost", path: "/" },
    { name: "bc_rt", value: "mock-refresh-token", domain: "localhost", path: "/" },
  ]);
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({ json: { isAdmin: false, userId: "u1" } }),
  );
  await page.route("**/api/backend/**", (route) => {
    const api = new URL(route.request().url()).pathname.replace("/api/backend", "");
    if (api === "/v1/statement") return route.fulfill({ json: STATEMENT });
    if (api === `/v1/statement/inbound/${WIRE.id}`) return route.fulfill({ json: WIRE });
    if (api === "/v1/onboarding/company") {
      return route.fulfill({
        json: {
          legalName: "Exportadora Brasileira de Cafés Especiais LTDA",
          cnpj: "12345678000190",
          cnae: null,
        },
      });
    }
    return route.fulfill({ json: {} });
  });
  await page.addInitScript((value) => localStorage.setItem("bravachain_theme", value), theme);
  await page.goto(path);
}

/** Elements with text that go past the screen, even when a parent hides the excess. */
const cutOff = (page: Page, scope: string) =>
  page.locator(scope).evaluateAll((roots) =>
    roots
      .flatMap((root) => [root, ...root.querySelectorAll("*")])
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 0.5)
      .map((el) => el.textContent),
  );

async function expectNoSideScroll(page: Page) {
  const wide = await page.evaluate(() =>
    [document.documentElement, document.querySelector("main")!].map(
      (el) => el.scrollWidth - el.clientWidth,
    ),
  );
  expect(wide).toEqual([0, 0]);
}

for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [360, 740],
] as const) {
  for (const theme of ["light", "dark"]) {
    test(`row and receipt at ${width}px, ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await open(page, "/extrato", theme);
      // Only once the rows came is the page ready for the click.
      await expect(page.getByRole("button", { name: "Histórico 3" })).toBeVisible();
      await expect(page.locator("html.dark")).toHaveCount(theme === "dark" ? 1 : 0);
      await page.getByRole("button", { name: "Histórico 3" }).click();
      const toggle = page.getByRole("button", { name: /Detalhes do recebimento/ });
      await expect(toggle).toHaveCount(1);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByText("− R$ 1.487,20")).toBeVisible();
      await page.getByText("Saque PIX").filter({ visible: true }).last().scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath("extrato.png") });
      await expectNoSideScroll(page);
      expect(await cutOff(page, "div:has(> div > button[aria-expanded=true])")).toEqual([]);

      await page.getByRole("link", { name: "Ver comprovante" }).click();
      // `next dev` compiles the route on the first visit.
      await expect(page).toHaveURL(`/extrato/comprovante/${WIRE.id}`, { timeout: 30_000 });
      await expect(page.getByText("12.345.678/0001-90")).toBeVisible();
      await page.screenshot({ path: info.outputPath("comprovante.png") });
      await expectNoSideScroll(page);
      expect(await cutOff(page, "main")).toEqual([]);
    });
  }
}
