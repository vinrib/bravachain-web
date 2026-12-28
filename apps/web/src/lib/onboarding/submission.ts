import { endpoints } from "@bravachain/api-client";
import { ApiError, apiFetch } from "@/lib/client-api";
import {
  attempt,
  count,
  filledText,
  flag,
  list,
  Mismatch,
  orMalformed,
  orNull,
  readMissing,
  record,
  text,
  type MissingItem,
} from "./dossier";
import { httpsUrl } from "./public-links";

/**
 * The sending of the registration to Avenia: the account there, its terms, the
 * submission and where it stands. As in `dossier.ts`, a body that does not match
 * the contract is an error.
 */

export const SITUATIONS = [
  "nao_enviado",
  "enviando",
  "em_analise",
  "precisa_corrigir",
  "precisa_suporte",
  "aprovado",
  "recusado",
  "expirado",
] as const;
export type Situation = (typeof SITUATIONS)[number];

export interface Submission {
  situacao: Situation;
  /** In the words of the API. */
  mensagem: string | null;
  atualizadoEm: string | null;
  podeReenviar: boolean;
}

/** One document of Avenia to be read before accepting. */
export interface AveniaDocument {
  ordem: number;
  nome: string;
  url: string;
}

export interface AveniaTerms {
  obrigatorio: boolean;
  /** Always given when there is something to accept. */
  versao: string | null;
  aceito: boolean;
  aceitoEm: string | null;
  documentos: AveniaDocument[];
}

const LOCKED = ["enviando", "em_analise", "precisa_suporte", "aprovado"] as const;
export type LockedSituation = (typeof LOCKED)[number];

/** Whether nothing of the registration can be changed now. */
export const isLocked = <S extends { situacao: Situation }>(
  submission: S,
): submission is S & { situacao: LockedSituation } =>
  LOCKED.includes(submission.situacao as LockedSituation);

/** Avenia gave it back: it can be changed, and maybe sent again. */
export const isReturned = <S extends { situacao: Situation }>(
  submission: S,
): submission is S & { situacao: Exclude<Situation, LockedSituation | "nao_enviado"> } =>
  submission.situacao !== "nao_enviado" && !isLocked(submission);

function moment(value: unknown): string {
  const result = text(value);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(result) || Number.isNaN(Date.parse(result))) throw new Mismatch();
  return result;
}

function readSubmission(raw: unknown): Submission {
  const r = record(raw);
  const situacao = SITUATIONS.find((item) => item === r.situacao);
  if (!situacao) throw new Mismatch();
  return {
    situacao,
    mensagem: orNull(r.mensagem, text),
    atualizadoEm: orNull(r.atualizadoEm, moment),
    podeReenviar: flag(r.podeReenviar),
  };
}

function readTerms(raw: unknown): AveniaTerms {
  const r = record(raw);
  const terms: AveniaTerms = {
    obrigatorio: flag(r.obrigatorio),
    versao: orNull(r.versao, filledText),
    aceito: flag(r.aceito),
    aceitoEm: orNull(r.aceitoEm, moment),
    documentos: list(r.documentos)
      .map((item) => {
        const document = record(item);
        const url = httpsUrl(text(document.url));
        if (!url) throw new Mismatch();
        return { ordem: count(document.ordem), nome: filledText(document.nome), url };
      })
      .sort((a, b) => a.ordem - b.ordem),
  };
  if (terms.aceito && !terms.aceitoEm) throw new Mismatch();
  // Nobody can accept what is not shown.
  const toAccept = terms.obrigatorio && !terms.aceito;
  if (toAccept && (!terms.versao || terms.documentos.length === 0)) throw new Mismatch();
  return terms;
}

/** What is missing, out of a `dossier_incomplete`; empty when it does not say. */
export function missingOfError(error: ApiError): MissingItem[] {
  return attempt(() => list(record(error.body).faltando).map(readMissing)) ?? [];
}

// --- Requests ---------------------------------------------------------------

const post = (path: string, body: object) =>
  apiFetch<unknown>(path, { method: "POST", body: JSON.stringify(body) });

export async function getSubmission(): Promise<Submission> {
  const raw = await apiFetch<unknown>(endpoints.onboarding.dossierSubmission);
  return orMalformed(attempt(() => readSubmission(raw)));
}

/** `again`: after a submission that Avenia gave back. */
export async function sendSubmission(
  termosVersao: string,
  { again }: { again: boolean },
): Promise<Submission> {
  const raw = await post(
    again ? endpoints.onboarding.dossierSubmissionResend : endpoints.onboarding.dossierSubmission,
    { declaracao: true, termosVersao },
  );
  return orMalformed(attempt(() => readSubmission(raw)));
}

/** Creates the account at Avenia. Only ever on a click of the person. */
export async function prepareAccount(): Promise<void> {
  const raw = await apiFetch<unknown>(endpoints.onboarding.dossierAccount, { method: "POST" });
  orMalformed(attempt(() => record(raw).pronto === true || null));
}

export async function getAveniaTerms(): Promise<AveniaTerms> {
  const raw = await apiFetch<unknown>(endpoints.onboarding.dossierTerms);
  return orMalformed(attempt(() => readTerms(raw)));
}

/** The contract gives no body for the answer. */
export async function acceptAveniaTerms(versao: string): Promise<void> {
  await post(endpoints.onboarding.dossierTermsAccept, { versao, aceito: true });
}
