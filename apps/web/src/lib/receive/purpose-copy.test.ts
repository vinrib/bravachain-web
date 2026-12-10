import { describe, expect, it } from "vitest";
import { RECEIVE_PURPOSE_COPY } from "./purpose-copy";

/**
 * Regulatory prohibited client-text patterns copied verbatim from
 * `bravachain-api/src/common/client-text-policy.ts` (`PROHIBITED_CLIENT_TEXT_PATTERNS`),
 * plus ACAM-specific guardrails ensuring Bravachain never claims to approve,
 * reject, validate, limit, hold, fine, or impose invented deadlines.
 */
const PROHIBITED_CLIENT_TEXT_PATTERNS: RegExp[] = [
  /c[âa]mbio/i,
  /\bspread\b/i,
  /taxa\s+de\s+convers[aã]o/i,
  /validade\s+legal/i,
  /\bsegundos\b/i,
  /em\s+tempo\s+real/i,
  /\btempo\s+real\b/i,
  /instant[âa]ne/i,
  /garantid[ao]/i,
  /melhor\s+taxa/i,
  /sem\s+custo/i,
  /autorizad[ao][^.\n]{0,40}banco\s+central/i,
  /\b(aprovamos|analisamos|liberamos|reprovamos)\b/i,
  /estamos\s+analisando/i,
  /\b(multa|penalidade)\b/i,
  /ilustrativ[ao]s?/i,
  /bravachain\s+(aprova|reprova|valida|limita|ret[ée]m|bloqueia|decide)/i,
];

const FORBIDDEN_CODE_IDENTIFIERS: RegExp[] = [
  /\bUP_TO_50K\b/,
  /\bABOVE_50K\b/,
  /\bAWAITING\b/,
  /\bINFORMED\b/,
  /\bNOT_APPLICABLE\b/,
  /\bINVALID_PURPOSE_CODE_STATUS\b/,
];

const MISSING_ACCENT_WORDS = [
  "nao",
  "codigo",
  "codigos",
  "operacao",
  "operacoes",
  "informacao",
  "informacoes",
  "duvida",
  "deposito",
  "depositos",
  "situacao",
  "verificacao",
  "proxima",
  "pagina",
  "invalido",
  "indisponivel",
];

function collectLeafStrings(
  node: unknown,
  path: string,
  out: Array<{ path: string; text: string }>,
): void {
  if (typeof node === "string") {
    out.push({ path, text: node });
    return;
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      collectLeafStrings(v, path ? `${path}.${k}` : k, out);
    }
  }
}

const allCopyEntries: Array<{ path: string; text: string }> = [];
collectLeafStrings(RECEIVE_PURPOSE_COPY, "RECEIVE_PURPOSE_COPY", allCopyEntries);

describe("RECEIVE_PURPOSE_COPY regulatory text policy compliance", () => {
  it("has centralized copy strings to scan", () => {
    expect(allCopyEntries.length).toBeGreaterThan(40);
  });

  for (const pattern of PROHIBITED_CLIENT_TEXT_PATTERNS) {
    it(`never matches prohibited pattern ${pattern.toString()}`, () => {
      const hits = allCopyEntries.filter(({ text }) => pattern.test(text));
      expect(hits).toEqual([]);
    });
  }

  it("never combines copy strings into any prohibited phrase across boundaries", () => {
    const joined = allCopyEntries.map((e) => e.text).join(" | ");
    for (const pattern of PROHIBITED_CLIENT_TEXT_PATTERNS) {
      expect(pattern.test(joined)).toBe(false);
    }
  });

  for (const pattern of FORBIDDEN_CODE_IDENTIFIERS) {
    it(`never leaks raw API enum ${pattern.toString()}`, () => {
      const hits = allCopyEntries.filter(({ text }) => pattern.test(text));
      expect(hits).toEqual([]);
    });
  }

  for (const word of MISSING_ACCENT_WORDS) {
    it(`never uses unaccented pt-BR word "${word}"`, () => {
      const re = new RegExp(`\\b${word}\\b`, "i");
      const hits = allCopyEntries.filter(({ text }) => re.test(text));
      expect(hits).toEqual([]);
    });
  }

  it("attributes validation errors and conflicts to Avenia, never Bravachain", () => {
    expect(RECEIVE_PURPOSE_COPY.outcomes.invalidCode).toContain("Avenia");
    expect(RECEIVE_PURPOSE_COPY.outcomes.conflict).toContain("Avenia");
    expect(RECEIVE_PURPOSE_COPY.drawer.intro).toContain("Avenia");
  });

  it("scopes page subtitle and empty-all copy to the purpose-code queue without claiming zero account receipts", () => {
    expect(RECEIVE_PURPOSE_COPY.page.subtitle).toBe(
      "Informe a finalidade dos recebimentos do exterior que exigem esse dado.",
    );
    expect(RECEIVE_PURPOSE_COPY.page.emptyAll).toBe(
      "Nenhum recebimento com finalidade a informar ou informada no momento.",
    );
    expect(RECEIVE_PURPOSE_COPY.page.emptyAll).not.toMatch(
      /nenhum recebimento ainda/i,
    );
    expect(RECEIVE_PURPOSE_COPY.page.emptyAwaiting).toBe(
      "Nenhum recebimento aguardando finalidade.",
    );
    expect(RECEIVE_PURPOSE_COPY.page.emptyInformed).toBe(
      "Nenhuma finalidade informada ainda.",
    );
  });
});
