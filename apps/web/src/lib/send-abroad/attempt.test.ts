// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attemptStore, checkAttempt, retryAttempt, startAttempt, SETTLE_MS } from "./attempt";
import type { Payout, SendBody } from "./types";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const BODY: SendBody = {
  outputCurrency: "USD",
  outputAmount: 1000,
  purposeCode: "12995",
  beneficiaryId: "ben_1",
  documentId: "doc_1",
  paymentReference: "INV 1",
  maxDebitAmountBrl: 5432.1,
};

const PAYOUT = {
  id: "pay_1",
  status: "PROCESSING",
  outputCurrency: "USD",
  outputAmount: "1000",
  debitAmountBrl: "5432.1",
  purposeCode: "12995",
  beneficiaryId: "ben_1",
  documentId: "doc_1",
  paymentReference: "INV 1",
  fees: [],
  message: null,
  createdAt: "2026-12-30T12:00:00.000Z",
  updatedAt: "2026-12-30T12:00:00.000Z",
};

const fetchMock = vi.fn();
const reply = (status: number, body: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
const sent = (call: number) => {
  const [url, init] = fetchMock.mock.calls[call] as [string, RequestInit];
  return {
    url,
    method: init.method,
    key: (init.headers as Record<string, string>)["Idempotency-Key"],
    body: init.body as string,
  };
};

const store = attemptStore("user_1");

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function lostAttempt() {
  fetchMock.mockRejectedValueOnce(new TypeError("network"));
  const result = await startAttempt(store, BODY, []);
  if (result.kind !== "unresolved") throw new Error(`expected unresolved, got ${result.kind}`);
  return result.attempt;
}

describe("startAttempt", () => {
  it("posts the body once, with a UUID v4 as the key", async () => {
    fetchMock.mockReturnValueOnce(reply(201, PAYOUT));
    await expect(startAttempt(store, BODY, [])).resolves.toEqual({ kind: "tracked", id: "pay_1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sent(0).url).toBe("/api/backend/v1/withdraw/swift");
    expect(sent(0).method).toBe("POST");
    expect(sent(0).key).toMatch(UUID_V4);
    expect(JSON.parse(sent(0).body)).toEqual(BODY);
    expect(store.read()).toBeNull();
  });

  it.each([
    [200, "FAILED"],
    [202, "PENDING"],
  ])("goes to the tracking on %i", async (status, situation) => {
    fetchMock.mockReturnValueOnce(reply(status, { ...PAYOUT, status: situation }));
    await expect(startAttempt(store, BODY, [])).resolves.toEqual({ kind: "tracked", id: "pay_1" });
  });

  it("is on disk before the request leaves, so that a reload finds it", async () => {
    let duringRequest: unknown = null;
    fetchMock.mockImplementationOnce(() => {
      duringRequest = attemptStore("user_1").read();
      return reply(201, PAYOUT);
    });
    await startAttempt(store, BODY, []);
    expect(duringRequest).toMatchObject({ key: sent(0).key, body: BODY });
  });

  it("sends nothing when the attempt cannot be written", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await expect(startAttempt(store, BODY, [])).resolves.toEqual({ kind: "storageBlocked" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends nothing while another attempt has no known result, even with another body", async () => {
    const open = await lostAttempt();
    const result = await startAttempt(store, { ...BODY, outputAmount: 2000 }, []);
    expect(result).toEqual({ kind: "unresolved", attempt: open, reason: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("makes a single request out of two confirmations at the same time", async () => {
    fetchMock.mockImplementation(() => reply(201, PAYOUT));
    await Promise.all([startAttempt(store, BODY, []), startAttempt(store, BODY, [])]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not mix the attempts of two people in the same browser", async () => {
    await lostAttempt();
    expect(attemptStore("user_2").read()).toBeNull();
  });

  it.each([
    ["500", () => reply(500, {})],
    ["502", () => reply(502, { code: "PROVIDER_UNAVAILABLE" })],
    ["503", () => reply(503, { code: "PROVIDER_WRITE_ERROR" })],
    ["504 without JSON", () => Promise.resolve(new Response("timeout", { status: 504 }))],
    ["408", () => reply(408, {})],
    ["a lost connection", () => Promise.reject(new TypeError("network"))],
    ["a timeout", () => Promise.reject(new DOMException("timeout", "TimeoutError"))],
    ["a 201 that cannot be read", () => Promise.resolve(new Response("<html>", { status: 201 }))],
    ["a 201 without the id", () => reply(201, { status: "PROCESSING" })],
  ])("does not know the result after %s, and does not repeat by itself", async (_name, answer) => {
    fetchMock.mockImplementationOnce(answer);
    const result = await startAttempt(store, BODY, []);
    expect(result).toMatchObject({ kind: "unresolved", reason: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.read()).toMatchObject({ key: sent(0).key, body: BODY });
  });

  it.each([
    [503, "SWIFT_PAYOUT_NOT_STARTED"],
    [422, "AVENIA_SWIFT_REJECTED"],
  ])("goes to the tracking when a %i brings the operation, already failed", async (status, code) => {
    fetchMock.mockReturnValueOnce(reply(status, { code, operationId: "pay_9", status: "FAILED" }));
    await expect(startAttempt(store, BODY, [])).resolves.toEqual({ kind: "tracked", id: "pay_9" });
    expect(store.read()).toBeNull();
  });

  it("gives back the new quote on SWIFT_QUOTE_CHANGED, without sending again", async () => {
    const quote = {
      outputCurrency: "USD",
      outputAmount: 1000,
      inputAmount: 5500.25,
      fees: [],
      validForSeconds: 15,
    };
    fetchMock.mockReturnValueOnce(reply(409, { code: "SWIFT_QUOTE_CHANGED", quote }));
    const result = await startAttempt(store, BODY, []);
    expect(result).toMatchObject({
      kind: "rejected",
      reason: "quoteChanged",
      quote: { inputAmount: 5500.25 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.read()).toBeNull();
  });

  it.each([
    [400, "INSUFFICIENT_BALANCE", "insufficientBalance"],
    [409, "DOCUMENT_NOT_READY", "documentNotReady"],
    [412, "AVENIA_ACCOUNT_NOT_READY", "accountNotReady"],
    [412, "AVENIA_SUBACCOUNT_MISSING", "accountNotReady"],
    [422, "AVENIA_SWIFT_REJECTED", "notAccepted"],
    [429, undefined, "rateLimited"],
    [404, "feature_disabled", "disabled"],
    [401, undefined, "session"],
  ])("knows that nothing was sent on %i %s", async (status, code, reason) => {
    fetchMock.mockReturnValueOnce(reply(status, { code }));
    await expect(startAttempt(store, BODY, [])).resolves.toMatchObject({ kind: "rejected", reason });
    expect(store.read()).toBeNull();
  });

  it("uses another key for the next confirmation after a known refusal", async () => {
    fetchMock.mockReturnValueOnce(reply(409, { code: "SWIFT_QUOTE_CHANGED" }));
    fetchMock.mockReturnValueOnce(reply(201, PAYOUT));
    await startAttempt(store, BODY, []);
    await startAttempt(store, { ...BODY, maxDebitAmountBrl: 5500.25 }, []);
    expect(sent(1).key).not.toBe(sent(0).key);
  });

  it("keeps the attempt on IDEMPOTENCY_KEY_REUSED: a send with this key exists", async () => {
    fetchMock.mockReturnValueOnce(reply(409, { code: "IDEMPOTENCY_KEY_REUSED" }));
    await expect(startAttempt(store, BODY, [])).resolves.toMatchObject({
      kind: "unresolved",
      reason: "keyReused",
    });
    expect(store.read()).not.toBeNull();
  });
});

describe("retryAttempt", () => {
  it("repeats the same key and the very same body", async () => {
    await lostAttempt();
    fetchMock.mockReturnValueOnce(reply(200, PAYOUT));
    // As after a reload: all it has is what is on disk.
    const onDisk = attemptStore("user_1").read()!;
    await expect(retryAttempt(store, onDisk)).resolves.toEqual({ kind: "tracked", id: "pay_1" });
    expect(sent(1).key).toBe(sent(0).key);
    expect(sent(1).body).toBe(sent(0).body);
    expect(store.read()).toBeNull();
  });

  it("still does not know the first result when only the repetition is refused", async () => {
    const attempt = await lostAttempt();
    fetchMock.mockReturnValueOnce(reply(409, { code: "SWIFT_QUOTE_CHANGED" }));
    const result = await retryAttempt(store, attempt);
    expect(result).toMatchObject({ kind: "unresolved", reason: "quoteChanged" });
    expect(store.read()).toMatchObject({ key: attempt.key, lastLostAt: attempt.lastLostAt });
  });
});

describe("checkAttempt", () => {
  const listed = (over: Partial<Payout> = {}) => ({ ...PAYOUT, ...over }) as Payout;
  const attempt = {
    key: "k",
    body: BODY,
    knownIds: ["old"],
    dispatches: 1,
    lastLostAt: 1_000_000,
  };
  const later = attempt.lastLostAt + SETTLE_MS;

  it("finds the send that came out of the attempt", () => {
    expect(checkAttempt(attempt, [listed()], later)).toEqual({
      match: listed(),
      others: [],
      canDiscard: false,
    });
  });

  it("does not take for it an equal send that was there before", () => {
    const check = checkAttempt(attempt, [listed({ id: "old" })], later);
    expect(check.match).toBeNull();
  });

  it("shows the other new sends, without taking them for the attempt", () => {
    const other = listed({ id: "x", documentId: "doc_2" });
    expect(checkAttempt(attempt, [other], later)).toMatchObject({ match: null, others: [other] });
  });

  it("only lets it go when it is not in the list and the request had time to end", () => {
    expect(checkAttempt(attempt, [], later - 1).canDiscard).toBe(false);
    expect(checkAttempt(attempt, [], later).canDiscard).toBe(true);
  });
});

describe("what is kept in the browser", () => {
  it("has only ids and the values of the send", async () => {
    await lostAttempt();
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(1);
    const saved = JSON.parse(localStorage.getItem(localStorage.key(0)!)!);
    expect(Object.keys(saved).sort()).toEqual(
      ["body", "dispatches", "key", "knownIds", "lastLostAt"].sort(),
    );
    expect(Object.keys(saved.body).sort()).toEqual(Object.keys(BODY).sort());
  });
});
