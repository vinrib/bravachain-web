import { RECEIVE_PURPOSE_COPY } from "./purpose-copy";
import type {
  PurposeCodeCatalogItem,
  PurposeCodeLocalizedText,
} from "./types";

export type CatalogLang = "pt" | "en" | "es";

export interface PurposeCodeGroup {
  id: string;
  label: string;
  items: PurposeCodeCatalogItem[];
}

/** Short opaque reference matching the approved mockup (last 8 chars uppercased). */
export function getShortTicketRef(ticketId: string): string {
  return ticketId.slice(-8).toUpperCase();
}

/**
 * Formats the ACAM band returned by the API without ever computing it locally.
 * Unknown or null values return `null` so raw backend identifiers never leak to the UI.
 */
export function formatPurposeBand(
  band: string | null | undefined,
): string | null {
  if (band === "UP_TO_50K") return RECEIVE_PURPOSE_COPY.table.bandUpTo50k;
  if (band === "ABOVE_50K") return RECEIVE_PURPOSE_COPY.table.bandAbove50k;
  return null;
}

/** Formats an ISO timestamp in pt-BR as `04 dez. 2026 • 14:22`. */
export function formatPurposeDateTime(
  iso: string | null | undefined,
): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const datePart = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
  const timePart = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `${datePart} • ${timePart}`;
}

/** Formats the USD reference value returned by the API (`usdAmount`) in pt-BR. */
export function formatUsdReferenceAmount(
  amount: number | null | undefined,
): string {
  if (amount == null || !Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/** Picks the localized string for `lang`, falling back to `pt -> en -> es`. */
export function pickLocalizedCatalogText(
  text: PurposeCodeLocalizedText | undefined | null,
  lang: CatalogLang,
): string {
  if (!text) return "";
  const preferred = text[lang]?.trim();
  if (preferred) return preferred;
  return (
    text.pt?.trim() ||
    text.en?.trim() ||
    text.es?.trim() ||
    ""
  );
}

/**
 * Groups Avenia catalog items by localized `group` label while strictly preserving
 * the exact order Avenia returned (no re-sorting, no recommended flag).
 */
export function groupPurposeCatalog(
  items: PurposeCodeCatalogItem[],
  lang: CatalogLang,
): PurposeCodeGroup[] {
  const groups: PurposeCodeGroup[] = [];
  const byKey = new Map<string, PurposeCodeGroup>();

  for (const item of items) {
    const label = pickLocalizedCatalogText(item.group, lang) || "—";
    const key = label.toLowerCase();
    let existing = byKey.get(key);
    if (!existing) {
      existing = {
        id: `group-${groups.length}`,
        label,
        items: [],
      };
      byKey.set(key, existing);
      groups.push(existing);
    }
    existing.items.push(item);
  }

  return groups;
}

/** Matches a catalog entry against a user query across code, group, and description in PT/EN/ES. */
export function matchesCatalogQuery(
  item: PurposeCodeCatalogItem,
  normalizedQuery: string,
): boolean {
  if (!normalizedQuery) return true;
  const haystacks = [
    item.code,
    item.group?.pt,
    item.group?.en,
    item.group?.es,
    item.description?.pt,
    item.description?.en,
    item.description?.es,
  ];
  return haystacks.some(
    (value) => typeof value === "string" && value.toLowerCase().includes(normalizedQuery),
  );
}

/** Generates a UUID v4 for the `Idempotency-Key` header. */
export function generateIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
