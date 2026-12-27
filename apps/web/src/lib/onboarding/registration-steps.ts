import { RAILS, type Completeness, type Dossier, type DossierApiStep } from "./dossier";

export const VERIFICATION_PATH = "/configuracoes/verificacao";

export const REGISTRATION_STEPS = [
  "inicio",
  "empresa",
  "atividade",
  "socios",
  "documentos",
  "revisao",
] as const;
export type RegistrationStep = (typeof REGISTRATION_STEPS)[number];

/** Steps the person fills in: all but the start. */
export const FILLED_STEPS_TOTAL = REGISTRATION_STEPS.length - 1;

/** The steps the API reports on, in screen order. It says nothing of the review. */
const API_STEP: ReadonlyArray<[RegistrationStep, DossierApiStep]> = [
  ["empresa", "empresa"],
  ["atividade", "declaracoes"],
  ["socios", "pessoas"],
  ["documentos", "documentos"],
];

/** Reads `?etapa=`; anything unknown is the start. */
export function parseStep(value: unknown): RegistrationStep {
  return REGISTRATION_STEPS.find((step) => step === value) ?? "inicio";
}

export function previousStep(step: RegistrationStep): RegistrationStep {
  return REGISTRATION_STEPS[REGISTRATION_STEPS.indexOf(step) - 1] ?? "inicio";
}

export function stepHref(step: RegistrationStep): string {
  return `${VERIFICATION_PATH}/empresa?etapa=${step}`;
}

/** Repeats what the BRL rail misses in the other rails; it is no field of a step. */
const LEVEL_1_PREREQUISITE = "pre_requisito_nivel1";

/** Steps with nothing missing in any rail; none without a valid reading. */
export function completedSteps(completeness: Completeness | null): Set<RegistrationStep> {
  if (!completeness) return new Set();
  const missing = new Set(
    RAILS.flatMap((rail) => completeness.rails[rail].faltando)
      .filter((item) => item.chave !== LEVEL_1_PREREQUISITE)
      .map((item) => item.etapa),
  );
  return new Set(API_STEP.filter(([, api]) => !missing.has(api)).map(([step]) => step));
}

/** Where to resume. With everything filled in, what is left is the review. */
export function firstIncompleteStep(completeness: Completeness): RegistrationStep {
  const done = completedSteps(completeness);
  return API_STEP.find(([step]) => !done.has(step))?.[0] ?? "revisao";
}

/** These come from the signup, so they do not show that this was started. */
const SIGNUP_FIELDS = new Set(["razaoSocial", "cnpj", "cnae", "dataConstituicao"]);

export function hasSavedData(dossier: Dossier): boolean {
  const filled = (value: unknown) =>
    Array.isArray(value) ? value.length > 0 : value !== null && value !== "";
  return (
    dossier.pessoas.length > 0 ||
    dossier.documentosEmpresa.length > 0 ||
    Object.values(dossier.declaracoes).some(filled) ||
    Object.entries(dossier.empresa).some(([key, value]) => !SIGNUP_FIELDS.has(key) && filled(value))
  );
}
