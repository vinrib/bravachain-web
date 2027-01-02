import { describe, it, expect } from "vitest";
import { normalizeStatement } from "./normalize";

describe("normalizeStatement", () => {
  it("maps the `transactions` list and coerces Decimal strings to numbers", () => {
    const raw = {
      summary: {
        totalInbound: "1000.50",
        totalWithdrawn: "250",
        averageRate: 0,
        periodStart: "2026-09-01",
        periodEnd: "2026-10-01",
      },
      transactions: [
        {
          id: "t1",
          type: "INBOUND",
          rail: "USD_WIRE",
          description: "Pagamento ACME",
          amountBrl: "1000.50",
          amountForeign: "200.00",
          foreignCurrency: "USD",
          rateApplied: "5.00",
          spread: null,
          runningBalance: "1000.50",
          reference: null,
          counterparty: "ACME INC",
          status: "COMPLETED",
          createdAt: "2026-09-10T12:00:00Z",
          internalId: "int-1",
        },
      ],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    };
    const out = normalizeStatement(raw);
    expect(out.summary.totalInbound).toBe(1000.5);
    expect(out.transactions).toHaveLength(1);
    const row = out.transactions[0]!;
    expect(row.type).toBe("INBOUND");
    expect(row.amountBrl).toBe(1000.5);
    expect(row.amountForeign).toBe(200);
    expect(row.rateApplied).toBe(5);
    expect(row.spread).toBeNull();
    expect(out.pagination.totalPages).toBe(1);
  });

  it("keeps nullable fields null and defaults missing ones", () => {
    const out = normalizeStatement({
      transactions: [{ id: "x", type: "WITHDRAWAL" }],
    });
    const row = out.transactions[0]!;
    expect(row.type).toBe("WITHDRAWAL");
    expect(row.amountBrl).toBe(0);
    expect(row.amountForeign).toBeNull();
    expect(row.foreignCurrency).toBeNull();
    expect(row.description).toBe("");
  });

  it("is safe on empty/garbage input", () => {
    expect(normalizeStatement(null).transactions).toEqual([]);
    expect(normalizeStatement({}).pagination.page).toBe(1);
    expect(normalizeStatement({ transactions: "nope" }).transactions).toEqual([]);
  });

  it("parses the new row category when present; null otherwise (PR #56)", () => {
    const out = normalizeStatement({
      transactions: [
        { id: "a", type: "INBOUND", category: "DEPOSIT" },
        { id: "b", type: "WITHDRAWAL", category: "REVERSAL" },
        { id: "c", type: "INBOUND", category: "UNKNOWN_CAT" },
        { id: "d", type: "INBOUND" },
      ],
    });
    expect(out.transactions.map((r) => r.category)).toEqual([
      "DEPOSIT",
      "REVERSAL",
      null,
      null,
    ]);
  });

  it("keeps the new summary fields nullable (null until the backend sends them)", () => {
    const absent = normalizeStatement({ summary: {} }).summary;
    expect(absent.ajustesEEstornos).toBeNull();
    expect(absent.averageRate).toBeNull();

    const present = normalizeStatement({
      summary: { ajustesEEstornos: "-12.50", averageRate: "5.1234" },
    }).summary;
    expect(present.ajustesEEstornos).toBe(-12.5);
    expect(present.averageRate).toBe(5.1234);
  });
});

describe("the `inbound` block of a row", () => {
  const INBOUND = {
    foreignAmount: 10000,
    foreignCurrency: "USD",
    grossBrl: 57200,
    rate: 5.72,
    commissionBrl: 1487.2,
    commissionPercent: 0.025,
    commissionFixed: { amount: 10, currency: "USD" },
    netBrl: 55712.8,
    method: "WIRE",
  };
  const inboundOf = (inbound: unknown, kind = "WIRE_IN") =>
    normalizeStatement({ transactions: [{ id: "a", type: "INBOUND", kind, inbound }] })
      .transactions[0]!.inbound;

  it("is kept when complete, also with decimals as text and no method", () => {
    expect(inboundOf(INBOUND)).toEqual(INBOUND);
    expect(inboundOf({ ...INBOUND, netBrl: "55712.80", method: null })).toEqual({
      ...INBOUND,
      method: null,
    });
    expect(inboundOf({ ...INBOUND, commissionFixed: { amount: 0, currency: "USD" } })).not.toBeNull();
  });

  it("is null when absent, or in a row of another kind", () => {
    expect(inboundOf(null)).toBeNull();
    expect(inboundOf(undefined)).toBeNull();
    expect(inboundOf("nope")).toBeNull();
    expect(inboundOf(INBOUND, "PIX_DEPOSIT")).toBeNull();
  });

  it.each(Object.keys(INBOUND))("is null as a whole without %s", (field) => {
    expect(inboundOf({ ...INBOUND, [field]: undefined })).toBeNull();
  });

  it.each([
    ["an amount that is not a number", { netBrl: "abc" }],
    ["a zero where there cannot be one", { grossBrl: 0 }],
    ["a negative commission", { commissionBrl: -1 }],
    ["a fixed part with no amount", { commissionFixed: { currency: "USD" } }],
    ["a fixed part with no currency", { commissionFixed: { amount: 10 } }],
    ["an unknown method", { method: "PIGEON" }],
  ])("is null as a whole with %s", (_name, over) => {
    expect(inboundOf({ ...INBOUND, ...over })).toBeNull();
  });
});
