// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { normalizeStatement } from "@/lib/statement/normalize";
import { rowTitle } from "@/lib/statement/display";

const flags = vi.hoisted(() => ({ enviarExterior: true }));
vi.mock("@/lib/feature-flags", () => ({ featureFlags: flags }));

import { StatementTableRow } from "./statement-table-row";

/** As `StatementService.mapEntry` gives it for the debit of a SWIFT payout. */
const RAW = {
  id: "le_1",
  type: "WITHDRAWAL",
  kind: "SWIFT_PAYOUT",
  category: "WITHDRAWAL",
  status: "PROCESSING",
  reversed: false,
  linkedWithdrawalId: "pay_1",
  label: "Envio internacional",
  direction: "DEBIT",
  description: "Envio internacional",
  amountBrl: 5432.1,
  runningBalance: 10,
  amountForeign: 1000,
  foreignCurrency: "USD",
  counterparty: null,
  createdAt: "2026-12-30T12:00:00.000Z",
  internalId: "BRV-20261230-0001",
};
const RETURNED =
  "Este pagamento não foi concluído e o valor está em tratamento. Fale com a Central de ajuda.";
const rowOf = (over = {}) =>
  normalizeStatement({ transactions: [{ ...RAW, ...over }] }).transactions[0]!;

afterEach(() => {
  cleanup();
  flags.enviarExterior = true;
});

describe("SWIFT_PAYOUT in the statement", () => {
  it("is not called a Pix withdrawal", () => {
    expect(rowTitle(rowOf())).toEqual({ title: "Envio internacional", sub: null });
    expect(rowTitle(rowOf(), "en").title).toBe("International transfer");
    expect(rowTitle(rowOf(), "es").title).toBe("Envío internacional");
  });

  it("shows the text of the API for an amount being handled", () => {
    expect(rowTitle(rowOf({ description: RETURNED })).sub).toBe(RETURNED);
  });

  it("leaves the Pix withdrawal as it was", () => {
    const pix = rowOf({ kind: "PIX_WITHDRAWAL", label: "Saque PIX", counterparty: "a@b.com" });
    expect(rowTitle(pix)).toEqual({ title: "Saque PIX", sub: "a@b.com" });
  });

  it("leads to the tracking, and not to the receipts of Pix", () => {
    render(<StatementTableRow row={rowOf()} onViewReceipts={() => {}} />);
    expect(screen.getByRole("link", { name: "Acompanhar envio" }).getAttribute("href")).toBe(
      "/enviar-exterior/pay_1",
    );
    expect(screen.queryByRole("button", { name: "Ver comprovante" })).toBeNull();
  });

  it("has no link while the route is off", () => {
    flags.enviarExterior = false;
    render(<StatementTableRow row={rowOf()} onViewReceipts={() => {}} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ver comprovante" })).toBeNull();
  });
});
