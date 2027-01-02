/**
 * Types for GET /v1/statement. Keys confirmed against the backend (main);
 * the list is `transactions`. Decimal values may arrive as string or number —
 * the normalizer coerces them. Only fields that exist in the contract are
 * mapped (null-tolerant), nothing invented.
 */
import type { StatementCategory } from "./category";

export type StatementFilterType = "ALL" | "INBOUND" | "WITHDRAWAL";
export type StatementRowType = "INBOUND" | "WITHDRAWAL";

export type InboundMethod = "WIRE" | "ACH" | "SEPA";

/** Amounts of a payment received from abroad, all of them worked out by the API. */
export interface StatementInbound {
  foreignAmount: number;
  foreignCurrency: string;
  grossBrl: number;
  rate: number;
  /** Positive; the screen adds the minus sign. */
  commissionBrl: number;
  /** A fraction: 0.025 is 2,5%. */
  commissionPercent: number;
  commissionFixed: { amount: number; currency: string };
  netBrl: number;
  /** null when the API does not know how the payment came in. */
  method: InboundMethod | null;
}

export interface StatementRow {
  id: string;
  type: StatementRowType;
  /** NEW (PR #56): DEPOSIT|WITHDRAWAL|REVERSAL|ADJUSTMENT. null until it ships. */
  category: StatementCategory | null;
  /** Finer than `type`, e.g. WIRE_IN, PIX_WITHDRAWAL or SWIFT_PAYOUT. */
  kind: string | null;
  /** Only in WIRE_IN, and only when complete. With it there is a receipt. */
  inbound: StatementInbound | null;
  /** The API's own (Portuguese) name for `kind`. */
  label: string | null;
  /** Id of the withdrawal or SWIFT payout this row belongs to. */
  linkedWithdrawalId: string | null;
  rail: string | null;
  description: string;
  amountBrl: number;
  amountForeign: number | null;
  foreignCurrency: string | null;
  rateApplied: number | null;
  spread: number | null;
  feeBrl: number | null;
  netAmountBrl: number | null;
  runningBalance: number;
  reference: string | null;
  counterparty: string | null;
  status: string;
  createdAt: string;
  internalId: string;
}

export interface StatementSummary {
  totalInbound: number;
  totalWithdrawn: number;
  /**
   * NEW (PR #56): soma líquida de ajustes e estornos do período. null até o
   * backend enviar — o cartão só aparece quando presente.
   */
  ajustesEEstornos: number | null;
  /**
   * Taxa média enviada pelo backend. null quando não aplicável — exibir "—".
   * Nunca recalculada no front, nunca derivada de rateApplied.
   */
  averageRate: number | null;
  periodStart: string;
  periodEnd: string;
}

export interface StatementPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface StatementResponse {
  summary: StatementSummary;
  transactions: StatementRow[];
  pagination: StatementPagination;
}

export interface StatementQuery {
  startDate?: string;
  endDate?: string;
  type?: StatementFilterType;
  page?: number;
  limit?: number;
}
