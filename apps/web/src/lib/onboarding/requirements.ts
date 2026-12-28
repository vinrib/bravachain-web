import type { FieldProblems } from "./autosave";
import {
  RAILS,
  type CompanyFields,
  type Completeness,
  type DeclarationFields,
  type MissingItem,
  type Rail,
} from "./dossier";
import {
  amountRule,
  cnpjRule,
  countRule,
  dateRule,
  naicsRule,
  postalCodeRule,
  textRule,
  type FieldRule,
} from "./fields";
import { LEVEL_1_PREREQUISITE, missingItems, type RegistrationStep } from "./registration-steps";

export const DESCRIPTION_MIN = 200;
export const DESCRIPTION_MAX = 2000;
export const OPENING_REASON_MAX = 2000;
export const JUSTIFICATION_MIN = 200;
export const JUSTIFICATION_MAX = 4000;
export const ACCOUNT_USE_MIN = 400;
export const ACCOUNT_USE_MAX = 8000;

/** The country shown until the person chooses one. */
export const DEFAULT_COUNTRY = "BR";

export const countryOf = (values: Pick<CompanyFields, "addressCountry">) =>
  values.addressCountry ?? DEFAULT_COUNTRY;

/** Parts of the address that count as filling it in. */
export const ADDRESS_PARTS = [
  "addressStreet",
  "addressCity",
  "addressState",
  "addressPostalCode",
] as const;

function fits<V>(rule: FieldRule<V>, value: V | null): boolean {
  if (value === null) return false;
  const parsed = rule.parse(rule.format(value));
  return parsed.ok && parsed.value !== null;
}

const filled = (value: string | null) => value !== null && value.trim() !== "";
const hasLength = (value: string | null, min: number) => (value?.trim().length ?? 0) >= min;

type Checks<F> = Array<[field: keyof F & string, ok: boolean]>;

/** First field, in screen order, that is missing or could not be saved. */
function firstBlocked<F>(checks: Checks<F>, problems: FieldProblems<F>) {
  return checks.find(([field, ok]) => !ok || problems[field])?.[0] ?? null;
}

/** Field that still keeps the person in the company step. Site and e-mail never do. */
export function companyBlocker(
  values: CompanyFields,
  problems: FieldProblems<CompanyFields>,
  today: string,
): (keyof CompanyFields & string) | null {
  return firstBlocked<CompanyFields>(
    [
      ["cnpj", fits(cnpjRule, values.cnpj)],
      ["dataConstituicao", fits(dateRule(today), values.dataConstituicao)],
      ["razaoSocial", filled(values.razaoSocial)],
      ["addressStreet", filled(values.addressStreet)],
      ["addressCity", filled(values.addressCity)],
      ["addressState", filled(values.addressState)],
      ["addressPostalCode", fits(postalCodeRule(countryOf(values)), values.addressPostalCode)],
      ["addressCountry", true],
      ["addressIsVirtual", values.addressIsVirtual !== null],
      ["naturezaJuridica", filled(values.naturezaJuridica)],
      ["employeeCount", fits(countRule, values.employeeCount)],
      ["naicsCode", fits(naicsRule, values.naicsCode)],
      ["businessDescription", hasLength(values.businessDescription, DESCRIPTION_MIN)],
    ],
    problems,
  );
}

/** Field that still keeps the person in the activity step. No answer is judged. */
export function declarationsBlocker(
  values: DeclarationFields,
  problems: FieldProblems<DeclarationFields>,
  locale: string,
): (keyof DeclarationFields & string) | null {
  const amount = (value: string | null, min: 0 | 1) =>
    fits(amountRule({ locale, min, stored: value }), value);
  const conditional: Checks<DeclarationFields> = [];
  if (values.isRegulated === false) {
    conditional.push([
      "notRegulatedJustification",
      hasLength(values.notRegulatedJustification, JUSTIFICATION_MIN),
    ]);
  }
  if (values.isRegulated === true) {
    conditional.push(
      ["licenseType", filled(values.licenseType)],
      ["licenseCountry", filled(values.licenseCountry)],
    );
  }
  if (values.actsForThirdParties === true) {
    conditional.push([
      "accountUseDescription",
      hasLength(values.accountUseDescription, ACCOUNT_USE_MIN),
    ]);
  }

  return firstBlocked<DeclarationFields>(
    [
      ["openingReason", fits(textRule(OPENING_REASON_MAX), values.openingReason)],
      ["accountPurposes", values.accountPurposes.length > 0],
      ["fundSources", values.fundSources.length > 0],
      ["avgMonthlyRevenueBand", filled(values.avgMonthlyRevenueBand)],
      ["monthlyTxCountBand", filled(values.monthlyTxCountBand)],
      ["annualRevenueUsd", amount(values.annualRevenueUsd, 0)],
      ["estimatedMonthlyVolumeUsd", amount(values.estimatedMonthlyVolumeUsd, 1)],
      ["bearerShares", values.bearerShares !== null],
      ["actsForThirdParties", values.actsForThirdParties !== null],
      ["belongsToFoundation", values.belongsToFoundation !== null],
      ["isRegulated", values.isRegulated !== null],
      ["issuedToken", values.issuedToken !== null],
      ...conditional,
      ["mainClientCountries", values.mainClientCountries.length > 0],
    ],
    problems,
  );
}

type Missing = ReturnType<typeof missingItems>[number];

/** Whether the API misses nothing, in any currency. */
export const isComplete = ({ rails }: Completeness) => RAILS.every((rail) => rails[rail].completo);

/** An item to fill in before sending, with the currencies that wait for it. */
export type MissingToSend = Missing & { rails: Rail[] };

export const sameItem = (a: MissingItem, b: MissingItem) =>
  a.chave === b.chave && a.pessoaId === b.pessoaId;

/** Everything the API still misses, each item once. */
export function missingToSend(completeness: Completeness): MissingToSend[] {
  const { rails } = completeness;
  const lists = (rail: Rail, wanted: (item: MissingItem) => boolean) =>
    rails[rail].faltando.some(wanted);
  return missingItems(completeness)
    .filter((item, index, all) => all.findIndex((other) => sameItem(item, other)) === index)
    .map((item) => {
      const ofReais = lists("brl", (other) => sameItem(item, other));
      return {
        ...item,
        rails: RAILS.filter((rail) =>
          lists(
            rail,
            (other) =>
              sameItem(item, other) || (ofReais && other.chave === LEVEL_1_PREREQUISITE),
          ),
        ),
      };
    });
}

function labelsOf(completeness: Completeness | null, wanted: (item: Missing) => boolean): string[] {
  if (!completeness) return [];
  return [...new Set(missingItems(completeness).filter(wanted).map((item) => item.rotulo))];
}

/** What the API still misses in a step, in its own words, each once. */
export const missingLabels = (completeness: Completeness | null, step: RegistrationStep) =>
  labelsOf(completeness, (item) => item.step === step);

/** What it misses in the people step that is of no one in particular. */
export const missingOfNoOne = (completeness: Completeness | null) =>
  labelsOf(completeness, (item) => item.step === "socios" && !item.pessoaId);

const isPersonDocument = (item: Missing) =>
  item.pessoaId !== undefined && item.etapa === "documentos";

/** What it misses in the people step, without the files. */
export const missingOfPeople = (completeness: Completeness | null) =>
  labelsOf(completeness, (item) => item.step === "socios" && !isPersonDocument(item));

/** The people who miss a file, with the files of each. */
export function missingPersonDocuments(completeness: Completeness | null) {
  if (!completeness) return [];
  const ids = missingItems(completeness).flatMap((item) =>
    isPersonDocument(item) ? [item.pessoaId!] : [],
  );
  return [...new Set(ids)].map((id) => ({
    id,
    labels: labelsOf(completeness, (item) => isPersonDocument(item) && item.pessoaId === id),
  }));
}

/** What it misses of one person, the files included. */
export const missingOfPerson = (completeness: Completeness | null, id: string) =>
  labelsOf(completeness, (item) => item.pessoaId === id);
