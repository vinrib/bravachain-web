import { endpoints } from "@bravachain/api-client";
import { ApiError, apiFetch } from "@/lib/client-api";

/**
 * Typed client of the company registration (`/v1/onboarding/dossier*`).
 *
 * Every body is validated: one that does not match the contract is an error,
 * never an empty registration, or the person would fill it all in again.
 */

/** `PUT .../company` takes the address flat, unlike the GET. This is its shape. */
export interface CompanyFields {
  razaoSocial: string | null;
  cnpj: string | null;
  cnae: string | null;
  /** Civil date, YYYY-MM-DD. */
  dataConstituicao: string | null;
  naturezaJuridica: string | null;
  naicsCode: string | null;
  businessDescription: string | null;
  website: string | null;
  socialMediaUrl: string | null;
  companyEmail: string | null;
  employeeCount: number | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressPostalCode: string | null;
  addressCountry: string | null;
  addressIsVirtual: boolean | null;
}

export interface DeclarationFields {
  accountPurposes: string[];
  fundSources: string[];
  avgMonthlyRevenueBand: string | null;
  /** Decimal text, as typed or as the API sent it. */
  annualRevenueUsd: string | null;
  estimatedMonthlyVolumeUsd: string | null;
  expectedMonthlyDepositsBand: string | null;
  monthlyTxCountBand: string | null;
  openingReason: string | null;
  bearerShares: boolean | null;
  actsForThirdParties: boolean | null;
  belongsToFoundation: boolean | null;
  isRegulated: boolean | null;
  licenseType: string | null;
  licenseCountry: string | null;
  notRegulatedJustification: string | null;
  mainClientCountries: string[];
  issuedToken: boolean | null;
  tokenSaleInfo: Record<string, unknown> | null;
  accountUseDescription: string | null;
}

/** The body of a person, with the address flat as in the POST and the PATCH. */
export interface PersonFields {
  fullName: string | null;
  cpf: string | null;
  dateOfBirth: string | null;
  nationality: string | null;
  birthCountry: string | null;
  /** SOCIO and/or ADMIN. */
  roles: string[];
  /** Decimal text. */
  ownershipPercent: string | null;
  ownershipIsIndirect: boolean | null;
  officerTitle: string | null;
  email: string | null;
  phone: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressPostalCode: string | null;
  addressCountry: string | null;
  docType: string | null;
  docNumber: string | null;
  docIssuerCountry: string | null;
  docExpiryDate: string | null;
}

/** A file the API has; the replaced ones do not come. */
export interface PersonDocument {
  id: string;
  type: string;
  issuedAt: string | null;
}

export interface Person {
  id: string;
  fields: PersonFields;
  acceptsTerms: boolean;
  documents: PersonDocument[];
}

export interface Dossier {
  empresa: CompanyFields;
  declaracoes: DeclarationFields;
  pessoas: Person[];
  documentosEmpresa: CompanyDocument[];
  sugestao: Suggestion;
}

/** A file of the company the API has; the replaced ones do not come. */
export interface CompanyDocument {
  id: string;
  type: string;
  /** Civil dates. */
  issuedAt: string | null;
  referenceDate: string | null;
  sizeBytes: number | null;
}

/** What the account has for the fields still empty. Never filled in by itself. */
export interface Suggestion {
  razaoSocial: string | null;
  cnpj: string | null;
}

export const RAILS = ["brl", "usd", "eur", "intl"] as const;
export type Rail = (typeof RAILS)[number];

const API_STEPS = ["empresa", "declaracoes", "pessoas", "documentos"] as const;
export type DossierApiStep = (typeof API_STEPS)[number];

export interface MissingItem {
  chave: string;
  rotulo: string;
  etapa: DossierApiStep;
  /** Given when it is of one person. */
  pessoaId?: string;
}

export interface RailCompleteness {
  completo: boolean;
  faltando: MissingItem[];
  vencendoEmDias?: number;
}

export interface Completeness {
  rails: Record<Rail, RailCompleteness>;
  avisos: CompletenessNotice[];
}

/** Something to know, in the words of the API. Holds nothing. */
export interface CompletenessNotice {
  chave: string;
  mensagem: string;
  /** Given when it is of one person. */
  pessoaId?: string;
}

/** The API answered, but not with what the contract says. Carries no content. */
export class DossierResponseError extends Error {
  constructor(reason: "malformed" | "locked" | "amount") {
    super(`dossier: ${reason}`);
    this.name = "DossierResponseError";
  }
}

/** The API has the registration turned off (404 `{ code: "feature_disabled" }`). */
export function isDossierDisabled(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404 && err.code === "feature_disabled";
}

/** The registration was already sent, so nothing of it can be changed. */
export function isDossierLocked(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409 && err.code === "dossier_locked";
}

// --- Validation -------------------------------------------------------------
// The readers are also used by `submission.ts`.

type Raw = Record<string, unknown>;

export class Mismatch extends Error {}

export function record(value: unknown): Raw {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Mismatch();
  return value as Raw;
}

export function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Mismatch();
  return value;
}

export function text(value: unknown): string {
  if (typeof value !== "string") throw new Mismatch();
  return value;
}

export function filledText(value: unknown): string {
  const result = text(value);
  if (!result.trim()) throw new Mismatch();
  return result;
}

export function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Mismatch();
  return value;
}

export function flag(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Mismatch();
  return value;
}

/** Decimals come as text; plain numbers are accepted and kept as text too. */
function decimal(value: unknown): string {
  const result = typeof value === "number" ? String(value) : text(value);
  if (!/^\d+(\.\d+)?$/.test(result)) throw new Mismatch();
  return result;
}

/** The API stores a civil date and sends it as midnight UTC. */
function civilDate(value: unknown): string {
  const result = text(value);
  if (!/^\d{4}-\d{2}-\d{2}(T|$)/.test(result)) throw new Mismatch();
  return result.slice(0, 10);
}

/** `null` is an empty field; an absent key is a mismatch. */
export function orNull<T>(value: unknown, read: (value: unknown) => T): T | null {
  return value === null ? null : read(value);
}

const textOrNull = (value: unknown) => orNull(value, text);
const flagOrNull = (value: unknown) => orNull(value, flag);

export function attempt<T>(read: () => T): T | null {
  try {
    return read();
  } catch (err) {
    if (err instanceof Mismatch) return null;
    throw err;
  }
}

function readCompany(raw: unknown): CompanyFields {
  const r = record(raw);
  const address = record(r.endereco);
  return {
    razaoSocial: textOrNull(r.razaoSocial),
    cnpj: textOrNull(r.cnpj),
    cnae: textOrNull(r.cnae),
    dataConstituicao: orNull(r.dataConstituicao, civilDate),
    naturezaJuridica: textOrNull(r.naturezaJuridica),
    naicsCode: textOrNull(r.naicsCode),
    businessDescription: textOrNull(r.businessDescription),
    website: textOrNull(r.website),
    socialMediaUrl: textOrNull(r.socialMediaUrl),
    companyEmail: textOrNull(r.companyEmail),
    employeeCount: orNull(r.employeeCount, count),
    addressStreet: textOrNull(address.street),
    addressCity: textOrNull(address.city),
    addressState: textOrNull(address.state),
    addressPostalCode: textOrNull(address.postalCode),
    addressCountry: textOrNull(address.country),
    addressIsVirtual: flagOrNull(r.addressIsVirtual),
  };
}

function readDeclarations(raw: unknown): DeclarationFields {
  const r = record(raw);
  return {
    accountPurposes: list(r.accountPurposes).map(text),
    fundSources: list(r.fundSources).map(text),
    avgMonthlyRevenueBand: textOrNull(r.avgMonthlyRevenueBand),
    annualRevenueUsd: orNull(r.annualRevenueUsd, decimal),
    estimatedMonthlyVolumeUsd: orNull(r.estimatedMonthlyVolumeUsd, decimal),
    expectedMonthlyDepositsBand: textOrNull(r.expectedMonthlyDepositsBand),
    monthlyTxCountBand: textOrNull(r.monthlyTxCountBand),
    openingReason: textOrNull(r.openingReason),
    bearerShares: flagOrNull(r.bearerShares),
    actsForThirdParties: flagOrNull(r.actsForThirdParties),
    belongsToFoundation: flagOrNull(r.belongsToFoundation),
    isRegulated: flagOrNull(r.isRegulated),
    licenseType: textOrNull(r.licenseType),
    licenseCountry: textOrNull(r.licenseCountry),
    notRegulatedJustification: textOrNull(r.notRegulatedJustification),
    mainClientCountries: list(r.mainClientCountries).map(text),
    issuedToken: flagOrNull(r.issuedToken),
    tokenSaleInfo: orNull(r.tokenSaleInfo, record),
    accountUseDescription: textOrNull(r.accountUseDescription),
  };
}

function readPerson(raw: unknown): Person {
  const r = record(raw);
  const address = record(r.endereco);
  return {
    id: filledText(r.id),
    fields: {
      fullName: textOrNull(r.fullName),
      cpf: textOrNull(r.cpf),
      dateOfBirth: orNull(r.dateOfBirth, civilDate),
      nationality: textOrNull(r.nationality),
      birthCountry: textOrNull(r.birthCountry),
      roles: list(r.roles).map(text),
      ownershipPercent: orNull(r.ownershipPercent, decimal),
      ownershipIsIndirect: flagOrNull(r.ownershipIsIndirect),
      officerTitle: textOrNull(r.officerTitle),
      email: textOrNull(r.email),
      phone: textOrNull(r.phone),
      addressStreet: textOrNull(address.street),
      addressCity: textOrNull(address.city),
      addressState: textOrNull(address.state),
      addressPostalCode: textOrNull(address.postalCode),
      addressCountry: textOrNull(address.country),
      docType: textOrNull(r.docType),
      docNumber: textOrNull(r.docNumber),
      docIssuerCountry: textOrNull(r.docIssuerCountry),
      docExpiryDate: orNull(r.docExpiryDate, civilDate),
    },
    acceptsTerms: flag(r.acceptsTerms),
    documents: list(r.documentos).map((item) => {
      const doc = record(item);
      return {
        id: filledText(doc.id),
        type: filledText(doc.type),
        issuedAt: orNull(doc.issuedAt, civilDate),
      };
    }),
  };
}

/** `idKey`: the upload answers with the id under another name. */
function readCompanyDocument(raw: unknown, idKey = "id"): CompanyDocument {
  const doc = record(raw);
  return {
    id: filledText(doc[idKey]),
    type: filledText(doc.type),
    // Without these it is still a file, only one that cannot be told to be valid.
    issuedAt: orNull(doc.issuedAt ?? null, civilDate),
    referenceDate: orNull(doc.referenceDate ?? null, civilDate),
    sizeBytes: orNull(doc.sizeBytes ?? null, count),
  };
}

/** Only a help: whatever is wrong with it is as if it had not come. */
function readSuggestion(raw: unknown): Suggestion {
  const r = (raw ?? {}) as Raw;
  const read = (value: unknown) => (typeof value === "string" && value.trim()) || null;
  return { razaoSocial: read(r.razaoSocial), cnpj: read(r.cnpj) };
}

export function parseDossier(raw: unknown): Dossier | null {
  return attempt(() => {
    const r = record(raw);
    return {
      empresa: readCompany(r.empresa),
      declaracoes: readDeclarations(r.declaracoes),
      pessoas: list(r.pessoas).map(readPerson),
      documentosEmpresa: list(r.documentosEmpresa).map((item) => readCompanyDocument(item)),
      sugestao: readSuggestion(r.sugestao),
    };
  });
}

export function readMissing(raw: unknown): MissingItem {
  const missing = record(raw);
  const etapa = API_STEPS.find((step) => step === missing.etapa);
  if (!etapa) throw new Mismatch();
  return {
    chave: filledText(missing.chave),
    rotulo: filledText(missing.rotulo),
    etapa,
    ...(missing.pessoaId == null ? null : { pessoaId: filledText(missing.pessoaId) }),
  };
}

function readRail(raw: unknown): RailCompleteness {
  const r = record(raw);
  const completo = flag(r.completo);
  const faltando = list(r.faltando).map(readMissing);
  // Contradictory rails could mark an unfinished step as done.
  if (completo !== (faltando.length === 0)) throw new Mismatch();
  return r.vencendoEmDias == null
    ? { completo, faltando }
    : { completo, faltando, vencendoEmDias: count(r.vencendoEmDias) };
}

export function parseCompleteness(raw: unknown): Completeness | null {
  return attempt(() => {
    const r = record(raw);
    const rails = record(r.rails);
    return {
      rails: {
        brl: readRail(rails.brl),
        usd: readRail(rails.usd),
        eur: readRail(rails.eur),
        intl: readRail(rails.intl),
      },
      avisos: list(r.avisos).map((item) => {
        const notice = record(item);
        return {
          chave: filledText(notice.chave),
          mensagem: filledText(notice.mensagem),
          ...(notice.pessoaId == null ? null : { pessoaId: filledText(notice.pessoaId) }),
        };
      }),
    };
  });
}

export function orMalformed<T>(parsed: T | null): T {
  if (parsed === null) throw new DossierResponseError("malformed");
  return parsed;
}

// --- Requests ---------------------------------------------------------------

const lockedListeners = new Set<() => void>();
const writesUnderWay = new Set<Promise<void>>();

/** Calls `listener` whenever a write finds the registration locked. Returns how to stop. */
export function onDossierLocked(listener: () => void): () => void {
  lockedListeners.add(listener);
  return () => void lockedListeners.delete(listener);
}

/** Resolves once no write is on its way, whether they worked or not. */
export async function writesSettled(): Promise<void> {
  while (writesUnderWay.size > 0) await Promise.all(writesUnderWay);
}

/** Every request that changes the registration goes through here. */
function write(path: string, init: RequestInit): Promise<unknown> {
  const request = (async () => {
    try {
      return await apiFetch<unknown>(path, init);
    } catch (error) {
      if (isDossierLocked(error)) lockedListeners.forEach((listener) => listener());
      throw error;
    }
  })();
  const done: Promise<void> = request.then(
    () => void writesUnderWay.delete(done),
    () => void writesUnderWay.delete(done),
  );
  writesUnderWay.add(done);
  return request;
}

export async function getDossier(): Promise<Dossier> {
  return orMalformed(parseDossier(await apiFetch<unknown>(endpoints.onboarding.dossier)));
}

export async function getDossierCompleteness(): Promise<Completeness> {
  return orMalformed(
    parseCompleteness(await apiFetch<unknown>(endpoints.onboarding.dossierCompleteness)),
  );
}

/** Blank text clears the field: the API refuses "" for e-mail, codes and dates. */
function blankToNull(changes: object): Raw {
  return Object.fromEntries(
    Object.entries(changes).map(([key, value]) => [
      key,
      typeof value === "string" && !value.trim() ? null : value,
    ]),
  );
}

function put(path: string, body: Raw): Promise<unknown> {
  return write(path, { method: "PUT", body: JSON.stringify(body) });
}

/** Turns decimal text into the numbers the API takes. */
function withNumbers(body: Raw, keys: readonly string[]): Raw {
  const result = { ...body };
  for (const key of keys) {
    if (typeof result[key] !== "string") continue;
    const amount = Number(result[key]);
    // NaN would go out as null in JSON and erase the stored amount.
    if (!Number.isFinite(amount)) throw new DossierResponseError("amount");
    result[key] = amount;
  }
  return result;
}

/** Partial: only the given keys change, and `null` clears. */
export async function saveCompany(changes: Partial<CompanyFields>): Promise<CompanyFields> {
  const raw = await put(endpoints.onboarding.dossierCompany, blankToNull(changes));
  const saved = orMalformed(parseDossier(raw));
  const locked = orMalformed(attempt(() => list(record(raw).lockedFields).map(text)));
  // The API ignored these, so telling the person they were saved would be false.
  if (locked.some((field) => field in changes)) throw new DossierResponseError("locked");
  return saved.empresa;
}

const AMOUNTS = ["annualRevenueUsd", "estimatedMonthlyVolumeUsd"] as const;

/** Partial: only the given keys change, and `null` clears. */
export async function saveDeclarations(
  changes: Partial<DeclarationFields>,
): Promise<DeclarationFields> {
  const body = withNumbers(blankToNull(changes), AMOUNTS);
  return orMalformed(parseDossier(await put(endpoints.onboarding.dossierDeclarations, body)))
    .declaracoes;
}

// --- People -----------------------------------------------------------------

const personJson = (changes: Partial<PersonFields>) =>
  JSON.stringify(withNumbers(blankToNull(changes), ["ownershipPercent"]));

/** Answers with the id. Without one there is no telling whether it was created. */
export async function createPerson(fields: Partial<PersonFields>): Promise<string> {
  const raw = await write(endpoints.onboarding.dossierPeople, {
    method: "POST",
    body: personJson(fields),
  });
  return orMalformed(attempt(() => filledText(record(raw).id)));
}

/** Partial: only the given keys change, and `null` clears. */
export async function updatePerson(id: string, changes: Partial<PersonFields>): Promise<void> {
  await write(endpoints.onboarding.dossierPerson(id), {
    method: "PATCH",
    body: personJson(changes),
  });
}

/** Makes this the one person who accepts the terms: the API clears the others. */
export async function setTermsPerson(id: string): Promise<void> {
  await write(endpoints.onboarding.dossierPerson(id), {
    method: "PATCH",
    body: JSON.stringify({ acceptsTerms: true }),
  });
}

export async function deletePerson(id: string): Promise<void> {
  await write(endpoints.onboarding.dossierPerson(id), { method: "DELETE" });
}

/** Sending again replaces the file of the same type; there is no removing it. */
export async function uploadCompanyDocument(
  type: string,
  file: File,
  date: { issuedAt?: string; referenceDate?: string },
  signal?: AbortSignal,
): Promise<CompanyDocument> {
  const body = new FormData();
  body.append("file", file);
  const raw = await write(endpoints.onboarding.dossierCompanyDocument(type, date), {
    method: "POST",
    body,
    signal,
  });
  return orMalformed(attempt(() => readCompanyDocument(raw, "documentId")));
}

/** Sending again replaces the file of the same type. */
export async function uploadPersonDocument(
  type: string,
  personId: string,
  file: File,
  issuedAt: string | null,
): Promise<PersonDocument> {
  const body = new FormData();
  body.append("file", file);
  const raw = await write(
    endpoints.onboarding.dossierPersonDocument(type, personId, issuedAt),
    { method: "POST", body },
  );
  return orMalformed(
    attempt(() => {
      const r = record(raw);
      return {
        id: filledText(r.documentId),
        type: filledText(r.type),
        issuedAt: orNull(r.issuedAt ?? null, civilDate),
      };
    }),
  );
}
