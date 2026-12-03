import { endpoints } from "@bravachain/api-client";
import { apiFetch } from "@/lib/client-api";
import type { StatusTone } from "@/lib/statement/status";
import { DEPOSIT_COPY } from "./copy";

export const MAX_RECENT_DEPOSITS = 5;

export interface DepositHistoryStatusView {
  label: string;
  tone: StatusTone;
}

export interface RecentDeposit {
  id: string;
  amountBrl: number;
  createdAt: string;
  status: string;
  expired?: boolean;
  expiresAt?: string | null;
}

type Obj = Record<string, unknown>;

function num(value: unknown): number {
  const n = typeof value === "string" ? Number(value) : (value as number);
  return Number.isFinite(n) ? n : 0;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function strN(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function isPastIso(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms <= Date.now();
}

/**
 * Maps a PIX deposit history status to the exact pt-BR badge label and tone:
 * - COMPLETED → "Saldo creditado" (green / success)
 * - PENDING → "Aguardando pagamento" (amber / processing), or "Expirado" if expired
 * - EXPIRED → "Expirado" (gray / neutral)
 * - FAILED / CANCELLED → "Falhou" (light red / error)
 */
export function mapDepositHistoryStatus(
  rawStatus: string,
  opts?: { expired?: boolean; expiresAt?: string | null },
): DepositHistoryStatusView {
  const s = (rawStatus || "").trim().toUpperCase();

  if (opts?.expired || /EXPIR/.test(s)) {
    return { label: DEPOSIT_COPY.status.expired, tone: "neutral" };
  }

  if (/^(COMPLETED|CONCLUDED|PAID|SETTLED|DONE|SUCCESS)$/.test(s) || /COMPLET|CONCLU|SETTLED|PAID|SUCCESS/.test(s)) {
    return { label: DEPOSIT_COPY.status.credited, tone: "success" };
  }

  if (/FAIL|CANCEL|REJECT|ERROR/.test(s)) {
    return { label: DEPOSIT_COPY.status.failed, tone: "error" };
  }

  if (/PEND|PROC|WAIT|ACTIVE|OPEN/.test(s)) {
    if (isPastIso(opts?.expiresAt)) {
      return { label: DEPOSIT_COPY.status.expired, tone: "neutral" };
    }
    return { label: DEPOSIT_COPY.status.waiting, tone: "processing" };
  }

  return { label: DEPOSIT_COPY.status.waiting, tone: "processing" };
}

/**
 * Identifies PIX deposits within the existing GET /v1/statement response.
 * The backend statement service sets `kind: "PIX_DEPOSIT"` specifically for
 * PIX deposits (distinct from `WIRE_IN`, `PIX_WITHDRAWAL`, `REFUND`, `ADJUSTMENT`).
 */
export function isPixDepositRow(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Obj;

  const kind = str(r.kind).toUpperCase();
  if (kind) return kind === "PIX_DEPOSIT";

  const category = str(r.category).toUpperCase();
  if (category && category !== "DEPOSIT") return false;

  const type = str(r.type).toUpperCase();
  if (type === "PIX_DEPOSIT") return true;

  const rail = str(r.rail).toUpperCase();
  if (rail === "PIX" && (type === "INBOUND" || type === "CREDIT" || type === "DEPOSIT")) {
    return true;
  }

  return false;
}

/**
 * Extracts and normalizes up to `maxItems` recent PIX deposits from a
 * GET /v1/statement payload, sorted newest-first.
 */
export function normalizeRecentDeposits(
  raw: unknown,
  maxItems: number = MAX_RECENT_DEPOSITS,
): RecentDeposit[] {
  const obj = (raw ?? {}) as Obj;
  const rows = Array.isArray(obj.transactions)
    ? obj.transactions
    : Array.isArray(raw)
      ? raw
      : [];

  return rows
    .filter(isPixDepositRow)
    .map((item, idx) => {
      const r = item as Obj;
      return {
        id: str(r.id) || str(r.internalId) || `deposit-${idx}`,
        amountBrl: Math.abs(num(r.amountBrl ?? r.amount)),
        createdAt: str(r.createdAt),
        status: str(r.status),
        expired: r.expired === true,
        expiresAt: strN(r.expiresAt),
      };
    })
    .sort((a, b) => {
      const ta = Date.parse(a.createdAt);
      const tb = Date.parse(b.createdAt);
      if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
      if (Number.isNaN(ta)) return 1;
      if (Number.isNaN(tb)) return -1;
      return tb - ta;
    })
    .slice(0, maxItems);
}

/** Formats an ISO timestamp as "DD/MM/YYYY · HH:mm" (pt-BR). */
export function formatDepositDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || "—";
  const date = d.toLocaleDateString("pt-BR");
  const time = d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${date} · ${time}`;
}

/** Fetches recent PIX deposits from the existing GET /v1/statement endpoint. */
export function getRecentDeposits(
  maxItems: number = MAX_RECENT_DEPOSITS,
): Promise<RecentDeposit[]> {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 90);
  const p = new URLSearchParams({
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
    type: "INBOUND",
    page: "1",
    limit: "50",
  });
  return apiFetch<unknown>(`${endpoints.statement.list}?${p.toString()}`).then((raw) =>
    normalizeRecentDeposits(raw, maxItems),
  );
}
