import {
  RAILS,
  type Completeness,
  type Dossier,
  type DossierApiStep,
  type MissingItem,
} from "./dossier";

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

/** The steps the API reports on, in screen order. It says nothing of the review. */
const API_STEP: ReadonlyArray<[RegistrationStep, DossierApiStep]> = [
  ["empresa", "empresa"],
  ["atividade", "declaracoes"],
  ["socios", "pessoas"],
  ["documentos", "documentos"],
];

/** Steps the person fills in. The start and the review ask for nothing. */
export const FILLED_STEPS_TOTAL = API_STEP.length;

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
export const LEVEL_1_PREREQUISITE = "pre_requisito_nivel1";

/** The step that asks for an item here: the files of a person are sent in the people step. */
export const stepOfItem = (item: MissingItem): RegistrationStep =>
  item.pessoaId ? "socios" : API_STEP.find(([, api]) => api === item.etapa)![0];

/** What the API still misses in the registration, each with the step that asks for it. */
export function missingItems(
  completeness: Completeness,
): Array<MissingItem & { step: RegistrationStep }> {
  return RAILS.flatMap((rail) => completeness.rails[rail].faltando)
    .filter((item) => item.chave !== LEVEL_1_PREREQUISITE)
    .map((item) => ({ ...item, step: stepOfItem(item) }));
}

export function nextStep(step: RegistrationStep): RegistrationStep {
  return REGISTRATION_STEPS[REGISTRATION_STEPS.indexOf(step) + 1] ?? "revisao";
}

/** Steps with nothing missing in any rail; none without a valid reading. */
export function completedSteps(completeness: Completeness | null): Set<RegistrationStep> {
  if (!completeness) return new Set();
  const missing = new Set(missingItems(completeness).map((item) => item.step));
  return new Set(API_STEP.map(([step]) => step).filter((step) => !missing.has(step)));
}

/** Where to resume. With everything filled in, what is left is the review. */
export function firstIncompleteStep(completeness: Completeness): RegistrationStep {
  const done = completedSteps(completeness);
  return API_STEP.find(([step]) => !done.has(step))?.[0] ?? "revisao";
}

/** `false` and 0 are answers; blank text, empty lists and `null` are not. */
function isFilled(value: unknown): boolean {
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "object" && value !== null) return Object.keys(value).length > 0;
  return value !== null;
}

/** Any filled field counts: creating the account fills in none of them. */
export function hasSavedData(dossier: Dossier): boolean {
  return (
    dossier.pessoas.length > 0 ||
    dossier.documentosEmpresa.length > 0 ||
    [...Object.values(dossier.empresa), ...Object.values(dossier.declaracoes)].some(isFilled)
  );
}
