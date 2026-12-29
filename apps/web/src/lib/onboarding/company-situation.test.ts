import { describe, expect, it } from "vitest";
import type { KycStatus } from "@bravachain/shared";
import { identityToShow } from "./company-situation";
import { submissionBody } from "./dossier.fixtures";
import { SITUATIONS, submissionWords, type Situation, type Submission } from "./submission";

const STATUSES: KycStatus[] = ["not_started", "pending", "under_review", "approved", "rejected"];

/** What changes; every other pair is shown as it came. */
const CHANGED: Partial<Record<Situation, Partial<Record<KycStatus, KycStatus>>>> = {
  em_analise: { not_started: "under_review", pending: "under_review" },
  enviando: { not_started: "pending" },
};

const pairs = [...SITUATIONS, null].flatMap((situacao) =>
  STATUSES.map((status) => [situacao, status] as const),
);

describe("identityToShow", () => {
  it.each(pairs)("flag on, %s: %s", (situacao, status) => {
    const expected = (situacao && CHANGED[situacao]?.[status]) ?? status;
    expect(identityToShow(status, situacao, true)).toBe(expected);
  });

  it.each(pairs)("flag off, %s: %s stays as it came", (situacao, status) => {
    expect(identityToShow(status, situacao, false)).toBe(status);
  });
});

describe("submissionWords", () => {
  const sent = (situacao: Situation, over: Partial<Submission> = {}) =>
    submissionBody(situacao, over) as Submission;

  it("keeps the message of the API in pt only", () => {
    for (const situacao of SITUATIONS.filter((item) => item !== "nao_enviado")) {
      const submission = sent(situacao);
      expect(submissionWords(submission, "pt").message).toBe(`Mensagem da API: ${situacao}`);
      expect(submissionWords(submission, "en").message).toBeNull();
      expect(submissionWords(submission, "es").message).toBeNull();
    }
  });

  it.each(["precisa_corrigir", "recusado", "expirado"] as const)(
    "%s: asks for the help center when nothing else says so",
    (situacao) => {
      for (const locale of ["en", "es"]) {
        expect(submissionWords(sent(situacao), locale).needsHelp).toBe(true);
        expect(submissionWords(sent(situacao, { podeReenviar: true }), locale).needsHelp).toBe(false);
      }
      // The message already says it.
      expect(submissionWords(sent(situacao), "pt").needsHelp).toBe(false);
      expect(submissionWords(sent(situacao, { mensagem: null }), "pt").needsHelp).toBe(true);
    },
  );

  it("does not ask for it while there is nothing to send again", () => {
    for (const situacao of ["enviando", "em_analise", "aprovado"] as const) {
      expect(submissionWords(sent(situacao), "en").needsHelp).toBe(false);
    }
  });
});
