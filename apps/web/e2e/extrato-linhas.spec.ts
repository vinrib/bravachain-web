import { test, expect, type Page } from "@playwright/test";

/**
 * Every kind of row of the Extrato: on mobile no text may overlap another, be
 * cut off or make the page scroll sideways. Every backend call is mocked at the
 * browser. The web server needs NEXT_PUBLIC_FEATURE_EXTRATO_V2, _RECIBOS and
 * _ENVIAR_EXTERIOR set to "true".
 */

const BASE = {
  type: "WITHDRAWAL",
  category: "WITHDRAWAL",
  status: "COMPLETED",
  label: "x",
  description: "x",
  amountForeign: null as number | null,
  foreignCurrency: null as string | null,
  counterparty: null as string | null,
  linkedWithdrawalId: null as string | null,
  createdAt: "2027-01-07T17:32:00.000Z",
  inbound: null,
};
const DONE = [
  {
    ...BASE,
    id: "pix",
    kind: "PIX_WITHDRAWAL",
    amountBrl: 1234567.89,
    counterparty: "0f8fad5b-d9cb-469f-a165-70867728950e",
    internalId: "BRV-20270107-0005",
  },
  {
    ...BASE,
    id: "swift",
    kind: "SWIFT_PAYOUT",
    status: "FAILED",
    amountBrl: 1234567.89,
    amountForeign: 200000,
    foreignCurrency: "USD",
    linkedWithdrawalId: "pay_1",
    description:
      "Este pagamento não foi concluído e o valor está em tratamento. Fale com a Central de ajuda.",
    internalId: "BRV-20270107-0004",
  },
  {
    ...BASE,
    id: "refund",
    type: "INBOUND",
    kind: "REFUND",
    category: "REVERSAL",
    amountBrl: 5432.1,
    internalId: "BRV-20270107-0003",
  },
  {
    ...BASE,
    id: "adjustment",
    kind: "ADJUSTMENT",
    category: "ADJUSTMENT",
    amountBrl: 0.01,
    internalId: "BRV-20270107-0002",
  },
  {
    ...BASE,
    id: "deposit",
    type: "INBOUND",
    kind: "PIX_DEPOSIT",
    category: "DEPOSIT",
    description: "Depósito PIX",
    amountBrl: 300,
    internalId: "BRV-20270107-0001",
  },
];
const ONGOING = [
  { ...DONE[0]!, id: "pix-2", status: "PROCESSING" },
  { ...DONE[4]!, id: "deposit-2", status: "PENDING" },
  {
    ...BASE,
    id: "held:1",
    type: "INBOUND",
    kind: "WIRE_IN",
    category: "DEPOSIT",
    status: "EM_ANALISE",
    description:
      "Estamos aguardando a confirmação do valor recebido para que ele apareça no seu saldo.",
    amountBrl: 0,
    amountForeign: 10000,
    foreignCurrency: "USD",
    internalId: "BRV-20270107-A001",
  },
];

async function open(page: Page, transactions: unknown[], theme: string) {
  await page.context().addCookies([
    { name: "bc_at", value: "mock-access-token", domain: "localhost", path: "/" },
    { name: "bc_rt", value: "mock-refresh-token", domain: "localhost", path: "/" },
  ]);
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({ json: { isAdmin: false, userId: "u1" } }),
  );
  await page.route("**/api/backend/**", (route) =>
    route.fulfill({
      json: route.request().url().includes("/v1/statement")
        ? { summary: {}, transactions, pagination: { page: 1, limit: 50, total: 9, totalPages: 1 } }
        : {},
    }),
  );
  await page.addInitScript((value) => localStorage.setItem("bravachain_theme", value), theme);
  await page.goto("/extrato");
}

/** Problems between the texts and the shortcuts that show inside one row. */
const layoutProblems = (page: Page) =>
  page.locator("main .divide-y > *").evaluateAll((rows) =>
    rows.flatMap((row) => {
      const boxes: Array<{ name: string; box: DOMRect }> = [];
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      const merged = new Map<Element, string>();
      while (walker.nextNode()) {
        const parent = walker.currentNode.parentElement!;
        merged.set(parent, (merged.get(parent) ?? "") + walker.currentNode.textContent);
      }
      for (const [el, text] of merged) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const box = range.getBoundingClientRect();
        // Of a text shortened with "…", only the part inside its element shows.
        const clipped = getComputedStyle(el).textOverflow === "ellipsis";
        if (clipped) box.width = Math.min(box.width, el.getBoundingClientRect().right - box.left);
        boxes.push({ name: text, box });
      }
      for (const el of row.querySelectorAll("a, button")) {
        boxes.push({ name: el.getAttribute("aria-label") ?? "", box: el.getBoundingClientRect() });
      }
      const shown = boxes.filter(({ box }) => box.width > 0 && box.height > 0);
      const limit = row.getBoundingClientRect();
      const out = shown
        .filter(({ box }) => box.left < limit.left || box.right > limit.right + 0.5)
        .map(({ name }) => `cut off: ${name}`);
      for (const [i, a] of shown.entries()) {
        for (const b of shown.slice(i + 1)) {
          const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
          const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
          // Boxes of text lines include some leading, so they may touch.
          if (x > 1 && y > 2) out.push(`overlap: ${a.name} / ${b.name}`);
        }
      }
      if (shown.length < 4) out.push("row without its content");
      return out;
    }),
  );

const sideScroll = (page: Page) =>
  page.evaluate(() =>
    [document.documentElement, document.querySelector("main")!].map(
      (el) => el.scrollWidth - el.clientWidth,
    ),
  );

for (const [width, theme] of [
  [390, "light"],
  [360, "dark"],
] as const) {
  test(`rows do not overlap at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1500 });
    await open(page, [...ONGOING, ...DONE], theme);
    await expect(page.getByRole("button", { name: "Em andamento 3" })).toBeVisible();
    await expect(page.getByText("Em análise").filter({ visible: true })).toHaveCount(1);
    await page.screenshot({ path: info.outputPath("andamento.png") });
    expect(await layoutProblems(page)).toEqual([]);
    expect(await sideScroll(page)).toEqual([0, 0]);

    await page.getByRole("button", { name: "Histórico 5" }).click();
    await expect(page.getByText("Saque PIX").filter({ visible: true }).last()).toBeVisible();
    await page.screenshot({ path: info.outputPath("historico.png") });
    expect(await layoutProblems(page)).toEqual([]);
    expect(await sideScroll(page)).toEqual([0, 0]);
    await expect(page.getByRole("button", { name: "Ver comprovante" })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Acompanhar envio" })).toHaveCount(1);
  });
}

test("rows on desktop", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page, DONE, "light");
  await page.getByRole("button", { name: "Histórico 5" }).click();
  await expect(page.getByRole("button", { name: "Ver comprovante" })).toBeVisible();
  await page.mouse.move(0, 0);
  await page.locator("main .divide-y").screenshot({ path: info.outputPath("rows.png") });
  expect(await layoutProblems(page)).toEqual([]);
});
