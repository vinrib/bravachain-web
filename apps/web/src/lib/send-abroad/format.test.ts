import { describe, expect, it } from "vitest";
import {
  amountToNumber,
  formatAmount,
  formatWhen,
  isReferenceValid,
  maskAmount,
} from "./format";

describe("maskAmount", () => {
  it.each([
    ["1", "1"],
    ["19500", "19.500"],
    ["19.5000", "195.000"],
    ["19.500,", "19.500,"],
    ["19.500,5", "19.500,5"],
    ["19.500,555", "19.500,55"],
    ["1500.", "1.500,"],
    ["1500.50", "1.500,50"],
    ["1,500.50", "1.500,50"],
    ["1.500", "1.500"],
    ["007", "7"],
    [",5", "0,5"],
    ["abc", ""],
    ["", ""],
  ])("shows %s as %s", (typed, shown) => {
    expect(maskAmount(typed, 2)).toBe(shown);
  });

  it("keeps the point of the thousands when a digit is erased", () => {
    expect(maskAmount("19.50", 2, "19.500")).toBe("1.950");
    expect(maskAmount("1.23,5", 2, "1.234,5")).toBe("123,5");
  });

  it("takes the point of a pasted number for the decimals", () => {
    expect(maskAmount("19.50", 2)).toBe("19,50");
  });

  it("has no decimals for the currencies without them", () => {
    expect(maskAmount("3000,50", 0)).toBe("3.000");
  });
});

describe("amountToNumber", () => {
  it.each([
    ["19.500,00", 19500],
    ["19.500,5", 19500.5],
    ["19.500,", 19500],
    ["0,00", null],
    ["", null],
  ])("reads %s as %s", (shown, value) => {
    expect(amountToNumber(shown)).toBe(value);
  });
});

describe("formatAmount", () => {
  it.each([
    [5432.1, "BRL", "R$ 5.432,10"],
    ["5432.1", "BRL", "R$ 5.432,10"],
    [108715, "BRL", "R$ 108.715,00"],
    ["1000", "USD", "US$ 1.000,00"],
    [3000, "JPY", "¥ 3.000"],
    [12.5, "BRLA", "R$ 12,50"],
    [7, "XYZ", "XYZ 7,00"],
  ])("shows %s %s as %s", (value, currency, shown) => {
    expect(formatAmount(value, currency)).toBe(shown);
  });

  it("never rounds: what is on the screen is what the API gave", () => {
    expect(formatAmount(5432.123456, "BRL")).toBe("R$ 5.432,123456");
  });
});

describe("isReferenceValid", () => {
  it.each(["", "INV BW-2026-1187", "a".repeat(35)])("accepts %s", (text) => {
    expect(isReferenceValid(text)).toBe(true);
  });
  it.each(["Pagamento nº 1187", "referência", "a/b", "a".repeat(36)])("refuses %s", (text) => {
    expect(isReferenceValid(text)).toBe(false);
  });
});

it("shows the date in the time of São Paulo", () => {
  expect(formatWhen("2026-12-30T02:05:00.000Z", "pt")).toBe("29/12/2026, 23:05");
});
