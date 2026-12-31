import { endpoints } from "@bravachain/api-client";
import { apiFetch } from "@/lib/client-api";
import {
  parsePayout,
  parsePayouts,
  parsePurposeCodes,
  parseQuote,
  type Availability,
  type BeneficiaryBody,
  type Payout,
  type PurposeCode,
  type Quote,
  type QuoteInput,
} from "./types";

const { swiftPayout } = endpoints;

/** The API checks the account, the document, the quote and the balance before it answers. */
const SEND_TIMEOUT_MS = 90_000;

/** Who is signed in, from the session of the BFF. */
export async function getSessionUserId(signal?: AbortSignal): Promise<string> {
  const response = await fetch("/api/auth/session", { signal });
  const body = response.ok ? ((await response.json()) as { userId?: unknown }) : null;
  if (typeof body?.userId !== "string" || !body.userId) throw new Error("no session");
  return body.userId;
}

export const getAvailability = (signal?: AbortSignal) =>
  apiFetch<Availability>(swiftPayout.availability, { signal });

export async function getQuote(input: QuoteInput, signal?: AbortSignal): Promise<Quote> {
  const quote = parseQuote(
    await apiFetch<unknown>(swiftPayout.quote, {
      method: "POST",
      body: JSON.stringify(input),
      signal,
    }),
  );
  if (!quote) throw new Error("unreadable quote");
  return quote;
}

export async function getPurposeCodes(
  band: string | null,
  signal?: AbortSignal,
): Promise<PurposeCode[]> {
  return parsePurposeCodes(await apiFetch<unknown>(swiftPayout.purposeCodes(band), { signal }));
}

export async function createBeneficiary(body: BeneficiaryBody, key: string): Promise<string> {
  const { beneficiaryId } = await apiFetch<{ beneficiaryId?: string }>(swiftPayout.beneficiaries, {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify(body),
  });
  if (!beneficiaryId) throw new Error("unreadable beneficiary");
  return beneficiaryId;
}

export function uploadInvoice(
  file: File,
  signal?: AbortSignal,
): Promise<{ documentId?: string; ready?: boolean }> {
  const body = new FormData();
  body.set("file", file);
  return apiFetch(swiftPayout.documents, { method: "POST", body, signal });
}

/** The request that moves money. `body` is the exact text to repeat with the same key. */
export async function postPayout(body: string, key: string): Promise<Payout> {
  return parsePayout(
    await apiFetch<unknown>(swiftPayout.root, {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    }),
  );
}

export async function getPayout(id: string, signal?: AbortSignal): Promise<Payout> {
  return parsePayout(await apiFetch<unknown>(swiftPayout.detail(id), { signal }));
}

/** The latest sends of the person, newest first. */
export async function listPayouts(signal?: AbortSignal): Promise<Payout[]> {
  return parsePayouts(await apiFetch<unknown>(`${swiftPayout.root}?limit=100`, { signal }));
}

export const receiptUrl = (id: string) => `/api/backend${swiftPayout.receipt(id)}`;
