import { describe, it, expect } from "vitest";
import {
  DEPOSIT_COPY,
  DEPOSIT_PAYER_OWNERSHIP_NOTICE,
  DEPOSIT_PRESET_CHIPS,
} from "./copy";

const FORBIDDEN_TERMS_AND_TIMEFRAMES = [
  "spread",
  "câmbio",
  "cambio",
  "taxa de conversão",
  "em tempo real",
  "instantâneo",
  "instantaneo",
  "assim que",
  "em segundos",
  "em minutos",
  "na hora",
  "imediato",
  "imediatamente",
  "aprovamos",
  "reprovamos",
  "limitamos",
  "retemos",
  "retém",
  "regra de titularidade",
] as const;

describe("Depósito copy guardrails", () => {
  it("contains no forbidden terms, placeholders, or promised timeframes", () => {
    const allCopy: string[] = [];
    const collect = (val: unknown) => {
      if (typeof val === "string") allCopy.push(val);
      else if (val && typeof val === "object") {
        Object.values(val).forEach(collect);
      }
    };
    collect(DEPOSIT_COPY);
    collect(DEPOSIT_PRESET_CHIPS);
    collect(DEPOSIT_PAYER_OWNERSHIP_NOTICE);

    const joined = allCopy.join(" \n ").toLowerCase();

    for (const term of FORBIDDEN_TERMS_AND_TIMEFRAMES) {
      expect(joined, `Deposit copy must not contain "${term}"`).not.toContain(term);
    }
  });

  it("keeps DEPOSIT_PAYER_OWNERSHIP_NOTICE empty by default", () => {
    expect(DEPOSIT_PAYER_OWNERSHIP_NOTICE).toBe("");
  });
});
