import { ApiError } from "@/lib/client-api";
import { postPayout } from "./api";
import { failureReason, type FailureReason } from "./errors";
import { parseQuote, type Payout, type Quote, type SendBody } from "./types";

/**
 * The confirmation of a send. It is written to disk before the request leaves
 * and stays there until its result is known: while it is there, no other send
 * starts, and repeating it takes the same key and the same body.
 *
 * It has no data of the bank account, only the id that the API gave for it.
 */
export interface SendAttempt {
  key: string;
  body: SendBody;
  /** Sends that were there before this one, not to take one of them for it. */
  knownIds: string[];
  dispatches: number;
  /** When the last request without a known result left. */
  lastLostAt: number;
}

export type SendResult =
  | { kind: "tracked"; id: string }
  /** Known: nothing was sent. `quote` comes with `quoteChanged`. */
  | { kind: "rejected"; reason: FailureReason; quote: Quote | null }
  /** Not known. `reason` is the refusal of the last repetition, if there was one. */
  | { kind: "unresolved"; attempt: SendAttempt; reason: FailureReason | null }
  /** Nothing was sent: without the record on disk a reload could send twice. */
  | { kind: "storageBlocked" };

/**
 * After this long, a request that is not in the list will not get there. Before
 * it writes the operation, the API makes up to six calls of 15 s, some repeated.
 */
export const SETTLE_MS = 5 * 60_000;

export interface AttemptStore {
  read: () => SendAttempt | null;
  /** Whether it was written. */
  write: (attempt: SendAttempt) => boolean;
  clear: () => void;
}

/** One per person: the key is only valid for the account that made it. */
export function attemptStore(userId: string): AttemptStore {
  const name = `bravachain_send_abroad:${userId}`;
  return {
    read() {
      try {
        const saved = JSON.parse(localStorage.getItem(name) ?? "null") as SendAttempt | null;
        return saved?.key && saved.body ? saved : null;
      } catch {
        return null;
      }
    },
    write(attempt) {
      try {
        localStorage.setItem(name, JSON.stringify(attempt));
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      try {
        localStorage.removeItem(name);
      } catch {
        // It could not be written either.
      }
    },
  };
}

/** Sends for the first time. With another attempt still open, gives that one back. */
export async function startAttempt(
  store: AttemptStore,
  body: SendBody,
  knownIds: string[],
): Promise<SendResult> {
  const open = store.read();
  if (open) return { kind: "unresolved", attempt: open, reason: null };
  return dispatch(store, {
    key: crypto.randomUUID(),
    body,
    knownIds,
    dispatches: 0,
    lastLostAt: 0,
  });
}

/** Repeats the same key and body. Only from a click of the person. */
export const retryAttempt = (store: AttemptStore, attempt: SendAttempt): Promise<SendResult> =>
  dispatch(store, attempt);

async function dispatch(store: AttemptStore, previous: SendAttempt): Promise<SendResult> {
  const attempt = { ...previous, dispatches: previous.dispatches + 1, lastLostAt: Date.now() };
  if (!store.write(attempt)) return { kind: "storageBlocked" };
  try {
    const { id } = await postPayout(JSON.stringify(attempt.body), attempt.key);
    store.clear();
    return { kind: "tracked", id };
  } catch (error) {
    const operationId = failedOperation(error);
    if (operationId) {
      store.clear();
      return { kind: "tracked", id: operationId };
    }
    if (!wasAnswered(error)) return { kind: "unresolved", attempt, reason: null };

    const reason = failureReason(error);
    if (previous.dispatches === 0 && reason !== "keyReused") {
      store.clear();
      return { kind: "rejected", reason, quote: quoteIn(error) };
    }
    // Only this repetition was refused: the first request may still get there.
    const kept = previous.dispatches === 0 ? attempt : { ...attempt, lastLostAt: previous.lastLostAt };
    store.write(kept);
    return { kind: "unresolved", attempt: kept, reason };
  }
}

/** A 4xx says that this request created nothing. Anything else says nothing. */
const wasAnswered = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408;

function bodyOf(error: unknown): Record<string, unknown> {
  const body = error instanceof ApiError ? error.body : null;
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

/** Some errors bring the operation, already failed and with nothing debited. */
function failedOperation(error: unknown): string | null {
  const { operationId, status } = bodyOf(error);
  return status === "FAILED" && typeof operationId === "string" && operationId ? operationId : null;
}

const quoteIn = (error: unknown): Quote | null => parseQuote(bodyOf(error).quote);

export interface AttemptCheck {
  /** The send that came out of the attempt. */
  match: Payout | null;
  /** Other sends made since then. */
  others: Payout[];
  canDiscard: boolean;
}

/** What the list of sends says about an attempt without a known result. */
export function checkAttempt(attempt: SendAttempt, payouts: Payout[], now: number): AttemptCheck {
  const recent = payouts.filter(({ id }) => !attempt.knownIds.includes(id));
  const match = recent.find((payout) => isOf(attempt.body, payout)) ?? null;
  return {
    match,
    others: recent.filter((payout) => payout !== match),
    canDiscard: !match && now - attempt.lastLostAt >= SETTLE_MS,
  };
}

const isOf = (body: SendBody, payout: Payout): boolean =>
  payout.beneficiaryId === body.beneficiaryId &&
  payout.documentId === body.documentId &&
  payout.outputCurrency === body.outputCurrency &&
  Number(payout.outputAmount) === body.outputAmount &&
  payout.purposeCode === body.purposeCode &&
  (payout.paymentReference ?? "") === (body.paymentReference ?? "");
