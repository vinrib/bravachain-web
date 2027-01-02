import en from "@/locales/en.json";
import es from "@/locales/es.json";
import pt from "@/locales/pt.json";
import { isOnHold } from "./status";
import type { StatementRow } from "./types";

const SWIFT_TITLE: Record<string, string> = {
  pt: pt.sendAbroad.statementTitle,
  en: en.sendAbroad.statementTitle,
  es: es.sendAbroad.statementTitle,
};

export function isSwiftPayout(row: StatementRow): boolean {
  return row.kind === "SWIFT_PAYOUT";
}

/** Foreign-currency symbol for the Moeda column (falls back to the code). */
const SYMBOL: Record<string, string> = { USD: "US$", EUR: "€", GBP: "£" };

export function formatForeign(row: StatementRow): string {
  if (row.amountForeign === null || !row.foreignCurrency) return "—";
  const sym = SYMBOL[row.foreignCurrency] ?? `${row.foreignCurrency} `;
  return `${sym} ${row.amountForeign.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Initials for the counterparty avatar (max two letters). */
export function initials(text: string): string {
  const parts = (text || "").trim().split(/\s+/).filter(Boolean);
  const a = parts[0]?.[0] ?? "";
  const b = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (a + b).toUpperCase() || "—";
}

/**
 * The display title + secondary line for a row, honoring the rules:
 * - SWIFT payout → "Envio internacional"; the API's text, when it says more
 *   than the name (an amount being handled), on its own line.
 * - Withdrawal → title "Saque PIX", destination (counterparty) on its own line.
 * - Never surface a backend `description` that mentions "bruto" or "taxa".
 */
export function rowTitle(
  row: StatementRow,
  locale = "pt",
): { title: string; sub: string | null } {
  if (isSwiftPayout(row)) {
    const said = row.description && row.description !== row.label ? row.description : null;
    return { title: SWIFT_TITLE[locale] ?? SWIFT_TITLE.pt!, sub: said };
  }
  if (row.type === "WITHDRAWAL") {
    // Destination is the PIX key (counterparty). When the backend starts
    // sending bankName, prefer it here.
    return { title: "Saque PIX", sub: row.counterparty };
  }
  // NOTE: for inbound, counterparty is currently the account holder (the
  // company itself), not the importer — a backend fix is pending. We display
  // it as-is; no front-side workaround.
  const desc = row.description ?? "";
  const hasInternal = /bruto|taxa/i.test(desc);
  const title = row.counterparty || (hasInternal ? "Recebimento" : desc || "Recebimento");
  return { title, sub: null };
}

const INBOUND_TEXT: Record<string, typeof pt.inboundReceipt> = {
  pt: pt.inboundReceipt,
  en: en.inboundReceipt,
  es: es.inboundReceipt,
};

export function isWireIn(row: StatementRow): boolean {
  return row.kind === "WIRE_IN";
}

/**
 * Title + secondary line of a payment received from abroad, in the Extrato. The
 * counterparty is never used. A payment on hold (EM_ANALISE) has no amount yet,
 * so the API's explanation takes the place of the method.
 */
export function wireInTitle(
  row: StatementRow,
  locale = "pt",
): { title: string; sub: string } {
  const text = INBOUND_TEXT[locale] ?? pt.inboundReceipt;
  const said = isOnHold(row.status) ? row.description : "";
  return {
    title: text.statementTitle,
    sub: said || text.methods[row.inbound?.method ?? "OTHER"],
  };
}

/** Amount as the API gave it: "US$ 10.000,00", or 4 decimals for a quote. */
export function formatInboundMoney(value: number, currency: string, decimals = 2): string {
  const symbol = currency === "BRL" ? "R$" : (SYMBOL[currency] ?? currency);
  return `${symbol} ${value.toLocaleString("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/** 0.025 → "2,5%". Up to 4 decimals, as in the PDF. */
export function formatFraction(fraction: number): string {
  return fraction.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 4 });
}

export const BRASILIA_TIME_ZONE = "America/Sao_Paulo";

/** pt-BR date + time (comma decimals handled elsewhere). Without `timeZone`, the browser's. */
export function formatRowDate(
  iso: string,
  timeZone?: string,
): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: iso, time: "" };
  return {
    date: d.toLocaleDateString("pt-BR", { timeZone }),
    time: d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone }),
  };
}
