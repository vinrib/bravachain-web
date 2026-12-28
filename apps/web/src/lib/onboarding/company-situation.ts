"use client";

import { featureFlags } from "@/lib/feature-flags";
import type { CompanyStep, VerificationTone } from "./company-verification";
import { isDossierDisabled } from "./dossier";
import type { Situation, Submission } from "./submission";
import { useSubmission } from "./use-submission";

/** Situations that say more than the company status does. */
export type SentSituation = Exclude<Situation, "nao_enviado" | "aprovado">;
export type SentSubmission = Submission & { situacao: SentSituation };

export const SITUATION_TONE: Record<SentSituation, VerificationTone> = {
  enviando: "analysis",
  em_analise: "analysis",
  precisa_suporte: "action",
  precisa_corrigir: "action",
  recusado: "rejected",
  expirado: "action",
};

export interface CompanySituation {
  /** The first reading is not over: what was sent may still show up. */
  loading: boolean;
  /** What was read, or `null` when it is not known. */
  submission: Submission | null;
  reload: () => void;
}

/**
 * Where the registration sent to Avenia stands, for the screens of a COMPANY
 * account outside of it. With the flag off nothing is requested. A failed
 * reading is not an error here: without it, only the company status counts.
 */
export function useCompanySituation(): CompanySituation {
  const enabled = featureFlags.cadastroEmpresa;
  const { data, failure, read } = useSubmission(enabled);
  return {
    loading: enabled && !data && !failure,
    submission: isDossierDisabled(failure) ? null : data,
    reload: () => {
      if (enabled) void read();
    },
  };
}

/**
 * The submission, when it is what tells where the company stands. An approval
 * only ever comes from the company status, which is also what releases the
 * account, and no older submission takes it back.
 */
export function sentSubmission(
  submission: Submission | null,
  step: CompanyStep,
): SentSubmission | null {
  if (!submission || step === "approved") return null;
  const { situacao } = submission;
  return situacao === "nao_enviado" || situacao === "aprovado" ? null : { ...submission, situacao };
}
