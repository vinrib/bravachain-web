// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import { ApiError } from "@/lib/client-api";
import { normalizeStatement } from "@/lib/statement/normalize";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client-api", async (original) => ({
  ...(await original<typeof import("@/lib/client-api")>()),
  apiFetch,
}));

import { InboundReceipt } from "./inbound-receipt";
import { StatementTableRow } from "./statement-table-row";

const INBOUND = {
  foreignAmount: 10000,
  foreignCurrency: "USD",
  grossBrl: 57200,
  rate: 5.72,
  commissionBrl: 1487.2,
  commissionPercent: 0.025,
  commissionFixed: { amount: 10, currency: "USD" },
  netBrl: 55712.8,
  method: "WIRE" as string | null,
};
const PAYER = "Pagador Estrangeiro Inc";
const RAW = {
  id: "le_1",
  type: "INBOUND",
  kind: "WIRE_IN",
  category: "DEPOSIT",
  status: "COMPLETED",
  label: "Recebimento do exterior",
  description: "Recebimento do exterior",
  amountBrl: 55712.8,
  amountForeign: 10000,
  foreignCurrency: "USD",
  counterparty: PAYER,
  // Already the 8th in UTC, still the 7th in Brasília.
  createdAt: "2027-01-08T01:30:00.000Z",
  internalId: "BRV-20270107-0001",
  inbound: INBOUND as unknown,
};

const show = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      {ui}
    </NextIntlClientProvider>,
  );
const showRow = (over = {}) =>
  show(
    <StatementTableRow
      row={normalizeStatement({ transactions: [{ ...RAW, ...over }] }).transactions[0]!}
      onViewReceipts={() => {}}
    />,
  );
/** Label → value of every line on the screen. */
const lines = () =>
  [...document.querySelectorAll("dl > div")].map((line) =>
    [...line.children].map((cell) => cell.textContent!.replace(/\s/g, " ")),
  );

afterEach(cleanup);

describe("payment received from abroad in the Extrato", () => {
  it("opens and closes, with the six values of the API in order", () => {
    showRow();
    const button = screen.getByRole("button", { name: "Detalhes do recebimento de R$ 55.712,80" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(lines()).toEqual([]);

    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(button.getAttribute("aria-controls")!)).not.toBeNull();
    expect(lines()).toEqual([
      ["Método de recebimento", "Wire / SWIFT"],
      ["Valor recebido", "US$ 10.000,00"],
      ["Cotação aplicada", "R$ 5,7200"],
      ["Total em reais", "R$ 57.200,00"],
      ["Comissão Bravachain (2,5% + US$ 10,00)", "− R$ 1.487,20"],
      ["Você recebe", "R$ 55.712,80"],
    ]);
    expect(screen.getByRole("link", { name: "Ver comprovante" }).getAttribute("href")).toBe(
      "/extrato/comprovante/le_1",
    );

    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(lines()).toEqual([]);
  });

  it("shows the title, the method and the day in Brasília, never who paid", () => {
    showRow();
    expect(screen.getAllByText("Recebimento do exterior")).toHaveLength(2); // desktop + mobile
    expect(screen.getByText("Wire / SWIFT · 07/01")).toBeTruthy();
    expect(screen.getByText("07/01/2027")).toBeTruthy();
    expect(document.body.textContent).not.toContain(PAYER);
  });

  it.each([
    ["WIRE", "Wire / SWIFT"],
    ["ACH", "ACH"],
    ["SEPA", "SEPA"],
    [null, "Transferência internacional"],
  ])("names the method %s", (method, name) => {
    showRow({ inbound: { ...INBOUND, method } });
    expect(screen.getByText(`${name} · 07/01`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button"));
    expect(lines()[0]).toEqual(["Método de recebimento", name]);
  });

  it.each([
    ["no block", null],
    ["an incomplete block", { ...INBOUND, rate: null }],
  ])("does not open with %s", (_name, inbound) => {
    showRow({ inbound });
    expect(screen.getAllByText("Recebimento do exterior")).toHaveLength(2);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("is on hold with the explanation of the API and no amount", () => {
    const waiting = "Estamos aguardando a confirmação do valor recebido.";
    showRow({ inbound: null, status: "EM_ANALISE", amountBrl: 0, description: waiting });
    expect(screen.getByText(waiting)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getAllByText("—")).toHaveLength(2); // desktop + mobile
    expect(document.body.textContent).not.toMatch(/R\$|≈|estimativa|Concluído/);
    for (const pill of screen.getAllByText("Em análise")) {
      expect(pill.className).not.toContain("bg-[#0b6b4f]");
    }
  });

  it("fills the pill only when it is completed", () => {
    showRow();
    for (const pill of screen.getAllByText("Concluído")) {
      expect(pill.className).toContain("bg-[#0b6b4f]");
      expect(pill.className).toContain("text-white");
    }
    cleanup();
    showRow({ inbound: null, status: "PROCESSING" });
    for (const pill of screen.getAllByText("Em processamento")) {
      expect(pill.className).not.toContain("bg-[#0b6b4f]");
    }
  });
});

describe("the other rows of the Extrato", () => {
  it("leaves the Pix withdrawal as it was", () => {
    const pix = { type: "WITHDRAWAL", category: "WITHDRAWAL", counterparty: "a@b.com" };
    showRow({ ...pix, kind: "PIX_WITHDRAWAL", inbound: null });
    expect(screen.getAllByText("Saque PIX").length).toBeGreaterThan(0);
    expect(screen.getByText("a@b.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ver comprovante" })).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  const out = { type: "WITHDRAWAL", category: "WITHDRAWAL", inbound: null };
  it.each([
    [
      "Pix withdrawal",
      { ...out, kind: "PIX_WITHDRAWAL", counterparty: "a@b.com", amountForeign: null },
      ["Saque PIX", "a@b.com · 07/01", "− R$ 55.712,80"],
    ],
    [
      "international transfer",
      { ...out, kind: "SWIFT_PAYOUT", label: "x", description: "x" },
      ["Envio internacional", "07/01", "− R$ 55.712,80", "US$ 10.000,00"],
    ],
    [
      "reversal",
      { kind: "REFUND", category: "REVERSAL", counterparty: null, inbound: null },
      ["Estorno", "07/01", "R$ 55.712,80"],
    ],
    [
      "adjustment",
      { kind: "ADJUSTMENT", category: "ADJUSTMENT", counterparty: null, inbound: null },
      ["Ajuste de conciliação", "07/01", "R$ 55.712,80"],
    ],
  ])("has a mobile card with the same content: %s", (_name, over, texts) => {
    showRow({ ...over, createdAt: "2027-01-07T15:00:00.000Z" });
    const card = document.querySelector<HTMLElement>('[class~="sm:hidden"]');
    expect(card).not.toBeNull();
    const text = card!.textContent!.replace(/\s/g, " ");
    for (const expected of [...texts, "Concluído", "BRV-20270107-0001"]) {
      expect(text).toContain(expected);
    }
  });

  it("leaves the Pix deposit as it was, even if a block came with it", () => {
    showRow({ kind: "PIX_DEPOSIT", counterparty: null, description: "Depósito PIX" });
    expect(screen.getAllByText("Depósito PIX").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Wire/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("receipt of a payment received from abroad", () => {
  const company = { legalName: "Empresa A Ltda", cnpj: "12345678000190", cnae: null };
  let answers: Record<string, () => unknown>;

  beforeEach(() => {
    answers = {
      "/v1/statement/inbound/le_1": () => RAW,
      "/v1/onboarding/company": () => company,
    };
    apiFetch.mockReset();
    apiFetch.mockImplementation(async (path: string) => answers[path]!());
  });

  it("shows the company, the values, the identifier and the PDF, never who paid", async () => {
    show(<InboundReceipt id="le_1" />);
    expect(await screen.findByText("Comprovante de recebimento")).toBeTruthy();
    expect(await screen.findByText("Empresa A Ltda")).toBeTruthy();
    expect(screen.getByText("07/01/2027 às 22:30 (horário de Brasília)")).toBeTruthy();
    expect(screen.getByText("Concluído").className).toContain("bg-[#0b6b4f]");
    expect(lines()).toEqual([
      ["Razão social", "Empresa A Ltda"],
      ["CNPJ", "12.345.678/0001-90"],
      ["Método de recebimento", "Wire / SWIFT"],
      ["Valor recebido", "US$ 10.000,00"],
      ["Cotação aplicada", "R$ 5,7200"],
      ["Total em reais", "R$ 57.200,00"],
      ["Comissão Bravachain (2,5% + US$ 10,00)", "− R$ 1.487,20"],
      ["Valor creditado", "R$ 55.712,80"],
    ]);
    expect(screen.getByText("Identificador: le_1")).toBeTruthy();
    const pdf = screen.getByRole("link", { name: "Baixar PDF" });
    expect(pdf.getAttribute("href")).toBe("/api/backend/v1/statement/inbound/le_1/receipt");
    expect(pdf.hasAttribute("download")).toBe(true);
    expect(screen.getByRole("link", { name: "Voltar ao extrato" }).getAttribute("href")).toBe(
      "/extrato",
    );
    expect(screen.getAllByText(/A Bravachain não custodia valores\./)).toHaveLength(1);
    expect(document.body.textContent).not.toContain(PAYER);
  });

  it.each([
    ["the row has no block", () => ({ ...RAW, inbound: null })],
    [
      "the API answers 404",
      () => {
        throw new ApiError(404, "Transação não encontrada");
      },
    ],
  ])("is not found when %s", async (_name, answer) => {
    answers["/v1/statement/inbound/le_1"] = answer;
    show(<InboundReceipt id="le_1" />);
    expect(await screen.findByText("Comprovante não encontrado")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Voltar ao extrato" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Baixar PDF" })).toBeNull();
  });

  it("offers to try again when the API fails, instead of saying it does not exist", async () => {
    answers["/v1/statement/inbound/le_1"] = () => {
      throw new ApiError(503, "down");
    };
    show(<InboundReceipt id="le_1" />);
    const retry = await screen.findByRole("button", { name: "Tentar novamente" });
    expect(screen.queryByText("Comprovante não encontrado")).toBeNull();
    answers["/v1/statement/inbound/le_1"] = () => RAW;
    fireEvent.click(retry);
    expect(await screen.findByText("Comprovante de recebimento")).toBeTruthy();
  });

  it("still shows the values when the company does not load", async () => {
    answers["/v1/onboarding/company"] = () => {
      throw new ApiError(503, "down");
    };
    show(<InboundReceipt id="le_1" />);
    expect(await screen.findByText("Não foi possível carregar os dados da empresa.")).toBeTruthy();
    expect(screen.getByText("Valor creditado")).toBeTruthy();
  });
});
