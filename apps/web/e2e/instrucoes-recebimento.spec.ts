import * as fs from "node:fs";
import * as path from "node:path";
import { test, expect, type Page } from "@playwright/test";

/**
 * E2E verification for `/instrucoes-de-recebimento` redesign:
 * - Covers USD, EUR, pending currency, and error states across desktop (1280) and mobile (390).
 * - Verifies exact account field labels/order, no horizontal overflow at 390px,
 *   rail summary stacking below the account card on mobile, and /recebimentos redirect.
 * - Requires NEXT_PUBLIC_FEATURE_RECEBIMENTOS=true in the running Next server.
 * - Optional SCREENSHOT_DIR env var writes full-page PNG captures outside the repo.
 */

const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR ?? "";

const FIXTURES = {
  me: {
    id: "u1",
    email: "marcia@empresa.com.br",
    name: "Marcia Alves",
    kycStatus: "APPROVED",
  },
  kyc: { ready: true, localKycStatus: "APPROVED" },
  accountsBoth: {
    accounts: [
      {
        currency: "USD",
        beneficiaryName: "ACME EXPORTADORA LTDA",
        bankName: "Modulus Bank",
        bankAddress: "1234 Very Long Street Name, Suite 5678, New York City, NY 10001, USA",
        accountNumber: "3123456789",
        routingNumber: "026073150",
        accountType: "CHECKING",
        paymentRail: "ACH / Wire",
        reference: "BRV-102938",
        confirmedAt: "2026-10-01T12:00:00Z",
      },
      {
        currency: "EUR",
        beneficiaryName: "ACME EXPORTADORA LTDA",
        beneficiaryAddress: "Av. Paulista, 1000, Conjunto 1204, Bela Vista, São Paulo, SP, Brasil",
        bankName: "Modulus Bank EU",
        iban: "DE89 3704 0044 0532 0130 00",
        swift: "COBADEFFXXX",
        confirmedAt: "2026-10-02T12:00:00Z",
      },
    ],
    pendingCurrencies: [],
  },
  accountsWithPending: {
    accounts: [
      {
        currency: "USD",
        beneficiaryName: "ACME EXPORTADORA LTDA",
        bankName: "Modulus Bank",
        accountNumber: "3123456789",
        routingNumber: "026073150",
        accountType: "CHECKING",
        paymentRail: "ACH / Wire",
      },
    ],
    pendingCurrencies: ["EUR"],
  },
};

type AccountsMockMode = "both" | "pending" | "error";

async function mockReceiveBackend(page: Page, mode: AccountsMockMode) {
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({ json: { isAdmin: false, userId: "u1" } }),
  );
  await page.route("**/api/backend/**", (route) => {
    const reqUrl = new URL(route.request().url());
    const apiPath = reqUrl.pathname.replace("/api/backend", "");

    if (apiPath === "/auth/me") return route.fulfill({ json: FIXTURES.me });
    if (apiPath === "/kyc/status") return route.fulfill({ json: FIXTURES.kyc });
    if (apiPath === "/v1/receive/accounts") {
      if (mode === "error") {
        return route.fulfill({
          status: 503,
          json: { message: "service_unavailable" },
        });
      }
      return route.fulfill({
        json:
          mode === "pending"
            ? FIXTURES.accountsWithPending
            : FIXTURES.accountsBoth,
      });
    }
    return route.fulfill({ json: {} });
  });
}

async function maybeSaveScreenshot(page: Page, name: string) {
  if (!SCREENSHOT_DIR) return;
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const prev = page.viewportSize();
  // DashboardLayout scrolls inside <main class="h-screen overflow-hidden">, so
  // grow the viewport height to fit the full <main> content before capturing.
  const fullHeight = await page.evaluate(() => {
    const main = document.querySelector("main");
    if (!main) return document.documentElement.scrollHeight;
    return Math.max(main.scrollHeight + 48, window.innerHeight);
  });
  if (prev && fullHeight > prev.height) {
    await page.setViewportSize({ width: prev.width, height: fullHeight });
  }
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, `${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
  if (prev && fullHeight > prev.height) {
    await page.setViewportSize(prev);
  }
}

test.beforeEach(async ({ context }) => {
  await context.addCookies([
    { name: "bc_at", value: "mock-access-token", domain: "localhost", path: "/" },
    { name: "bc_rt", value: "mock-refresh-token", domain: "localhost", path: "/" },
  ]);
});

for (const viewport of [
  { label: "desktop-1280", width: 1280, height: 900 },
  { label: "mobile-390", width: 390, height: 844 },
] as const) {
  test(`USD & EUR views render cleanly with exact field order at ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await mockReceiveBackend(page, "both");
    await page.goto("/instrucoes-de-recebimento", { waitUntil: "networkidle" });

    await expect(page.getByTestId("receive-steps-banner")).toBeVisible();
    await expect(page.getByTestId("account-card")).toBeVisible();
    await expect(page.getByTestId("rail-summary-card")).toBeVisible();
    await expect(page.getByTestId("exclusive-account-notice")).toBeVisible();
    await expect(page.getByTestId("track-payments-link")).toHaveAttribute(
      "href",
      "/extrato",
    );

    // Verify exact USD field order
    const usdLabels = await page
      .getByTestId("account-fields-list")
      .locator("> div p:first-child")
      .allTextContents();
    expect(usdLabels).toEqual([
      "Titular",
      "Banco",
      "Endereço do banco",
      "Número da conta",
      "Routing (ABA)",
      "Tipo de conta",
      "Tipo de transferência",
      "Referência",
    ]);

    // Mobile checks: no horizontal overflow and RailSummaryCard sits below AccountCard
    if (viewport.width === 390) {
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      );
      expect(noOverflow).toBe(true);

      const cardBox = await page.getByTestId("account-card").boundingBox();
      const summaryBox = await page
        .getByTestId("rail-summary-card")
        .boundingBox();
      expect(cardBox).not.toBeNull();
      expect(summaryBox).not.toBeNull();
      expect(summaryBox!.y).toBeGreaterThanOrEqual(
        cardBox!.y + cardBox!.height - 1,
      );
    }

    await maybeSaveScreenshot(page, `usd-${viewport.label}`);

    // Switch to EUR tab
    await page
      .getByRole("tablist", { name: /Selecionar moeda/i })
      .getByRole("tab", { name: /EUR/i })
      .click();
    const eurLabels = await page
      .getByTestId("account-fields-list")
      .locator("> div p:first-child")
      .allTextContents();
    expect(eurLabels).toEqual([
      "Titular",
      "Endereço do beneficiário",
      "Banco",
      "IBAN",
      "SWIFT/BIC",
    ]);

    if (viewport.width === 390) {
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      );
      expect(noOverflow).toBe(true);
    }

    await maybeSaveScreenshot(page, `eur-${viewport.label}`);
  });

  test(`Pending currency view renders PendingAccountCard at ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await mockReceiveBackend(page, "pending");
    await page.goto("/instrucoes-de-recebimento", { waitUntil: "networkidle" });

    await page
      .getByRole("tablist", { name: /Selecionar moeda/i })
      .getByRole("tab", { name: /EUR/i })
      .click();
    await expect(page.getByTestId("pending-account-card")).toBeVisible();
    await expect(page.getByTestId("account-card")).toHaveCount(0);

    if (viewport.width === 390) {
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      );
      expect(noOverflow).toBe(true);
    }

    await maybeSaveScreenshot(page, `pending-${viewport.label}`);
  });

  test(`Error state renders retry action at ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await mockReceiveBackend(page, "error");
    await page.goto("/instrucoes-de-recebimento", { waitUntil: "networkidle" });

    await expect(page.getByTestId("receive-error-card")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Tentar novamente" }),
    ).toBeVisible();

    if (viewport.width === 390) {
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      );
      expect(noOverflow).toBe(true);
    }

    await maybeSaveScreenshot(page, `error-${viewport.label}`);
  });
}

test("/recebimentos redirects to /instrucoes-de-recebimento", async ({
  page,
}) => {
  await mockReceiveBackend(page, "both");
  await page.goto("/recebimentos", { waitUntil: "networkidle" });
  await expect(page).toHaveURL(/\/instrucoes-de-recebimento$/);
});
