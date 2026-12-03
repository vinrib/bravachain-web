import { describe, it, expect } from "vitest";
import {
  formatDepositDateTime,
  isPixDepositRow,
  mapDepositHistoryStatus,
  normalizeRecentDeposits,
} from "./recent";

describe("mapDepositHistoryStatus", () => {
  it("maps COMPLETED to Saldo creditado (success)", () => {
    expect(mapDepositHistoryStatus("COMPLETED")).toEqual({
      label: "Saldo creditado",
      tone: "success",
    });
  });

  it("maps PENDING to Aguardando pagamento (processing)", () => {
    expect(mapDepositHistoryStatus("PENDING")).toEqual({
      label: "Aguardando pagamento",
      tone: "processing",
    });
  });

  it("maps PENDING with expired flag or past expiresAt to Expirado (neutral)", () => {
    expect(mapDepositHistoryStatus("PENDING", { expired: true })).toEqual({
      label: "Expirado",
      tone: "neutral",
    });
    expect(
      mapDepositHistoryStatus("PENDING", { expiresAt: "2020-01-01T00:00:00.000Z" }),
    ).toEqual({
      label: "Expirado",
      tone: "neutral",
    });
  });

  it("maps EXPIRED to Expirado (neutral)", () => {
    expect(mapDepositHistoryStatus("EXPIRED")).toEqual({
      label: "Expirado",
      tone: "neutral",
    });
  });

  it("maps FAILED and CANCELLED to Falhou (error)", () => {
    expect(mapDepositHistoryStatus("FAILED")).toEqual({
      label: "Falhou",
      tone: "error",
    });
    expect(mapDepositHistoryStatus("CANCELLED")).toEqual({
      label: "Falhou",
      tone: "error",
    });
  });
});

describe("isPixDepositRow & normalizeRecentDeposits", () => {
  it("filters only PIX_DEPOSIT rows and ignores WIRE_IN, WITHDRAWAL, REFUND, ADJUSTMENT", () => {
    const payload = {
      transactions: [
        { id: "d1", kind: "PIX_DEPOSIT", type: "INBOUND", amountBrl: 750, status: "COMPLETED", createdAt: "2026-08-10T14:20:00.000Z" },
        { id: "w1", kind: "WIRE_IN", type: "INBOUND", amountBrl: 15000, status: "COMPLETED", createdAt: "2026-08-11T10:00:00.000Z" },
        { id: "s1", kind: "PIX_WITHDRAWAL", type: "WITHDRAWAL", amountBrl: 300, status: "COMPLETED", createdAt: "2026-08-12T09:00:00.000Z" },
        { id: "r1", kind: "REFUND", type: "INBOUND", amountBrl: 300, status: "COMPLETED", createdAt: "2026-08-12T09:05:00.000Z" },
        { id: "a1", kind: "ADJUSTMENT", type: "INBOUND", amountBrl: 10, status: "COMPLETED", createdAt: "2026-08-12T09:10:00.000Z" },
        { id: "d2", kind: "PIX_DEPOSIT", type: "INBOUND", amountBrl: 1250, status: "PENDING", createdAt: "2026-08-14T16:45:00.000Z" },
      ],
    };

    const result = normalizeRecentDeposits(payload, 5);
    expect(result.map((r) => r.id)).toEqual(["d2", "d1"]);
    expect(result[0]?.amountBrl).toBe(1250);
    expect(result[1]?.amountBrl).toBe(750);
  });

  it("caps the list at maxItems (5)", () => {
    const payload = {
      transactions: Array.from({ length: 8 }, (_, idx) => ({
        id: `d-${idx}`,
        kind: "PIX_DEPOSIT",
        type: "INBOUND",
        amountBrl: 100 + idx,
        status: "COMPLETED",
        createdAt: new Date(Date.UTC(2026, 7, 1 + idx, 10, 0)).toISOString(),
      })),
    };
    const result = normalizeRecentDeposits(payload, 5);
    expect(result).toHaveLength(5);
    expect(result[0]?.id).toBe("d-7");
  });

  it("supports legacy rail=PIX inbound fallback when kind is absent", () => {
    expect(isPixDepositRow({ rail: "PIX", type: "INBOUND", category: "DEPOSIT" })).toBe(true);
    expect(isPixDepositRow({ rail: "PIX", type: "WITHDRAWAL", category: "WITHDRAWAL" })).toBe(false);
    expect(isPixDepositRow({ rail: "WIRE", type: "INBOUND", category: "DEPOSIT" })).toBe(false);
  });
});

describe("formatDepositDateTime", () => {
  it("formats ISO dates with dot separator DD/MM/YYYY · HH:mm", () => {
    const formatted = formatDepositDateTime("2026-08-10T14:20:00.000Z");
    expect(formatted).toMatch(/^\d{2}\/\d{2}\/\d{4} · \d{2}:\d{2}$/);
  });

  it("handles invalid dates gracefully", () => {
    expect(formatDepositDateTime("")).toBe("—");
  });
});
