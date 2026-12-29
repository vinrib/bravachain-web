/** The files of the registration: which ones there are and what can be sent as each. */

/** The one place with each limit: the check, the hint and the tests come from it. */
export const PERSON_FILE_MAX_MB = 10;
export const COMPANY_FILE_MAX_BYTES = 20_000_000;

/** Documents of the company. */
export const COMPANY_FILE_TYPES = [
  "CARTAO_CNPJ",
  "CONTRATO_SOCIAL",
  "CERTIDAO_JUNTA",
  "ALTERACAO_CONTRATUAL",
  "FICHA_CADASTRAL_JUNTA",
  "COMPROVANTE_ENDERECO_EMPRESA",
  "COMPROVANTE_ENDERECO_OPERACIONAL",
  "COMPROVANTE_CAPACIDADE_FINANCEIRA",
  "COMPROVANTE_RECEITA",
  "ORGANOGRAMA_ASSINADO",
  "ATOS_HOLDINGS",
  "ACORDO_SOCIOS",
] as const;
export type CompanyFileType = (typeof COMPANY_FILE_TYPES)[number];

/** Documents of identity, with the files each one is made of. */
export const ID_DOCUMENTS = {
  CNH: [
    { type: "CNH_FRENTE", side: "front" },
    { type: "CNH_VERSO", side: "back" },
  ],
  PASSAPORTE: [{ type: "PASSAPORTE", side: "photo" }],
  RNM_CRNM: [
    { type: "RNM_CRNM_FRENTE", side: "front" },
    { type: "RNM_CRNM_VERSO", side: "back" },
  ],
} as const;
export type IdDocument = keyof typeof ID_DOCUMENTS;
export const ID_DOCUMENT_KINDS = Object.keys(ID_DOCUMENTS) as IdDocument[];

export const ADDRESS_PROOF = "COMPROVANTE_ENDERECO_PESSOA";
export const POWERS_PROOF = "PROVA_PODERES";

export type PersonFileType =
  | (typeof ID_DOCUMENTS)[IdDocument][number]["type"]
  | typeof ADDRESS_PROOF
  | typeof POWERS_PROOF;

export type FileType = PersonFileType | CompanyFileType;

const isOfCompany = (type: FileType) => COMPANY_FILE_TYPES.includes(type as CompanyFileType);

/** The limit as it is shown. */
export const maxMegabytes = (type: FileType) =>
  isOfCompany(type) ? COMPANY_FILE_MAX_BYTES / 1_000_000 : PERSON_FILE_MAX_MB;

const maxBytes = (type: FileType) =>
  isOfCompany(type) ? COMPANY_FILE_MAX_BYTES : PERSON_FILE_MAX_MB * 1024 * 1024;

/** Files of a kind of document; none for one that is not known here. */
export function filesOfDocument(kind: string | null) {
  return ID_DOCUMENT_KINDS.includes(kind as IdDocument) ? ID_DOCUMENTS[kind as IdDocument] : [];
}

/** The kind of document that has this file; `null` for the others. */
export function documentOfFile(type: FileType): IdDocument | null {
  return (
    ID_DOCUMENT_KINDS.find((kind) => ID_DOCUMENTS[kind].some((file) => file.type === type)) ?? null
  );
}

const IMAGES = ["image/jpeg", "image/png"];

const PDF = ["application/pdf"];

/** What can be sent: identity only as an image, a document of the company only as a PDF. */
export const acceptedTypes = (type: FileType) => {
  if (documentOfFile(type)) return IMAGES;
  return isOfCompany(type) ? PDF : [...PDF, ...IMAGES];
};

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

/** What can be told without sending it. */
export function fileProblem(type: FileType, file: File): "tooLarge" | "wrongType" | null {
  // Some systems do not tell the type of the file.
  const mime = file.type || MIME_BY_EXTENSION[file.name.split(".").pop()!.toLowerCase()] || "";
  if (!acceptedTypes(type).includes(mime)) return "wrongType";
  return file.size > maxBytes(type) ? "tooLarge" : null;
}
