import type { CompanyDocument, Completeness } from "./dossier";
import { addMonths } from "./fields";
import type { CompanyFileType } from "./files";
import { missingItems } from "./registration-steps";

/** The files that go with a date, and under which name the API takes it. */
const DATE_KEYS: Partial<Record<CompanyFileType, "issuedAt" | "referenceDate">> = {
  CERTIDAO_JUNTA: "issuedAt",
  FICHA_CADASTRAL_JUNTA: "issuedAt",
  COMPROVANTE_ENDERECO_EMPRESA: "issuedAt",
  COMPROVANTE_ENDERECO_OPERACIONAL: "issuedAt",
  COMPROVANTE_CAPACIDADE_FINANCEIRA: "referenceDate",
  COMPROVANTE_RECEITA: "issuedAt",
  ORGANOGRAMA_ASSINADO: "issuedAt",
};
export const dateKeyOf = (type: CompanyFileType) => DATE_KEYS[type] ?? null;

export function dateOf(type: CompanyFileType, document: CompanyDocument | undefined) {
  const key = dateKeyOf(type);
  return (key && document?.[key]) ?? null;
}

/** Ways to prove who owns the company. One is enough, with all of its files. */
export const OWNERSHIP_PATHS = {
  articles: ["CONTRATO_SOCIAL"],
  certificate: ["CERTIDAO_JUNTA", "ALTERACAO_CONTRATUAL"],
  record: ["FICHA_CADASTRAL_JUNTA"],
} as const satisfies Record<string, readonly CompanyFileType[]>;
export type OwnershipPath = keyof typeof OWNERSHIP_PATHS;
export const OWNERSHIP_PATH_KEYS = Object.keys(OWNERSHIP_PATHS) as OwnershipPath[];

/** The currencies a document serves. */
type Use = "all" | "foreign" | "usdEur" | "intl";

interface Card {
  /** Key of its texts. */
  key: string;
  use: Use;
  /** Item of the completeness it answers to; `null` for the optional one. */
  missing: string | null;
  /** Why it is there, when not every company has it. */
  because?: "virtual" | "indirect" | "thirdParties";
}
export interface FileCard extends Card {
  type: CompanyFileType;
}
export interface OwnershipCard extends Card {
  type: null;
}
export type CompanyCard = FileCard | OwnershipCard;

/** The cards, in the order of the design. */
const CARDS = [
  { key: "cnpjCard", type: "CARTAO_CNPJ", use: "all", missing: "doc_cartao_cnpj" },
  { key: "ownership", type: null, use: "all", missing: "prova_quadro_societario" },
  {
    key: "address",
    type: "COMPROVANTE_ENDERECO_EMPRESA",
    use: "foreign",
    missing: "doc_comprovante_endereco_empresa",
  },
  {
    key: "operatingAddress",
    type: "COMPROVANTE_ENDERECO_OPERACIONAL",
    use: "foreign",
    missing: "doc_comprovante_endereco_operacional",
    because: "virtual",
  },
  {
    key: "balance",
    type: "COMPROVANTE_CAPACIDADE_FINANCEIRA",
    use: "usdEur",
    missing: "doc_comprovante_capacidade_financeira",
  },
  { key: "revenue", type: "COMPROVANTE_RECEITA", use: "usdEur", missing: "doc_comprovante_receita" },
  { key: "chart", type: "ORGANOGRAMA_ASSINADO", use: "intl", missing: "doc_organograma_assinado" },
  { key: "acts", type: "ATOS_HOLDINGS", use: "all", missing: "cadeia_societaria", because: "indirect" },
  { key: "agreement", type: "ACORDO_SOCIOS", use: "intl", missing: null, because: "thirdParties" },
] as const satisfies readonly CompanyCard[];
export type CardKey = (typeof CARDS)[number]["key"];

/** The answers that ask for more documents. */
export type CardConditions = Record<NonNullable<Card["because"]>, boolean>;

export const cardsFor = (conditions: CardConditions) =>
  CARDS.filter((card) => !("because" in card) || conditions[card.because]);

// --- Age --------------------------------------------------------------------

/** The rule of the API for the dated documents, in days. */
const FULL_VALIDITY_DAYS = 90;
const ACCEPTED_MAX_DAYS = 180;
const EXPIRING_SOON_DAYS = 15;
const CERTIFICATE_MONTHS = 6;

export type Age =
  | { status: "ready" | "old" | "expired" }
  | { status: "expiring"; days: number };

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * How old a document is. The completeness only says the shortest term of each
 * currency, not whose it is, so the one of each card is counted here. Whether
 * the document counts is still up to the API.
 */
export function ageOf(type: CompanyFileType, document: CompanyDocument, today: string): Age {
  if (!dateKeyOf(type)) return { status: "ready" };
  const date = dateOf(type, document);
  if (!date) return { status: "expired" };
  if (type === "COMPROVANTE_CAPACIDADE_FINANCEIRA") {
    // Of the last fiscal year that ended, or of the current one.
    const oldest = `${Number(today.slice(0, 4)) - 1}-12-31`;
    return { status: date >= oldest ? "ready" : "expired" };
  }
  if (type === "CERTIDAO_JUNTA") {
    return { status: today <= addMonths(date, CERTIFICATE_MONTHS) ? "ready" : "expired" };
  }
  const age = daysBetween(date, today);
  if (age > ACCEPTED_MAX_DAYS) return { status: "expired" };
  if (age > FULL_VALIDITY_DAYS) return { status: "old" };
  const days = FULL_VALIDITY_DAYS - age;
  return days > 0 && days <= EXPIRING_SOON_DAYS ? { status: "expiring", days } : { status: "ready" };
}

// --- Status -----------------------------------------------------------------

/** What the last completeness says of the documents. */
export interface Verdict {
  /** Items of the company still missing; `null` without a valid reading. */
  missing: ReadonlySet<string> | null;
  /** Whether it is newer than everything stored. */
  fresh: boolean;
}

export const verdictOf = (completeness: Completeness | null, fresh: boolean): Verdict => ({
  missing:
    completeness &&
    new Set(missingItems(completeness).filter((item) => !item.pessoaId).map((item) => item.chave)),
  fresh,
});

/**
 * `sent`: the API has the file, but has not said yet whether it counts.
 * `notCounted`: it has the file and still lists the item as missing.
 */
export type DocumentStatus = Age | { status: "sent" | "notCounted" };

export function statusOf(
  type: CompanyFileType,
  document: CompanyDocument,
  item: string | null,
  { missing, fresh }: Verdict,
  today: string,
): DocumentStatus {
  const age = ageOf(type, document, today);
  if (age.status === "expired" || item === null) return age;
  if (!missing) return { status: "sent" };
  if (missing.has(item)) return { status: fresh ? "notCounted" : "sent" };
  return age;
}

export const isReady = ({ status }: DocumentStatus) =>
  status === "ready" || status === "expiring" || status === "old";

/** The path that makes the ownership card ready, if any. */
export function readyPath(
  documents: readonly CompanyDocument[],
  verdict: Verdict,
  today: string,
): OwnershipPath | null {
  return (
    OWNERSHIP_PATH_KEYS.find((path) =>
      OWNERSHIP_PATHS[path].every((type) => {
        const document = documents.find((item) => item.type === type);
        return (
          document && isReady(statusOf(type, document, "prova_quadro_societario", verdict, today))
        );
      }),
    ) ?? null
  );
}
