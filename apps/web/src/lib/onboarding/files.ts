/** The files of a person: which ones there are and what can be sent as each. */

/** The one place with the limit: the check, the hint and the tests come from it. */
export const PERSON_FILE_MAX_MB = 10;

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

/** Files of a kind of document; none for one that is not known here. */
export function filesOfDocument(kind: string | null) {
  return ID_DOCUMENT_KINDS.includes(kind as IdDocument) ? ID_DOCUMENTS[kind as IdDocument] : [];
}

/** The kind of document that has this file; `null` for the proofs. */
export function documentOfFile(type: PersonFileType): IdDocument | null {
  return (
    ID_DOCUMENT_KINDS.find((kind) => ID_DOCUMENTS[kind].some((file) => file.type === type)) ?? null
  );
}

const IMAGES = ["image/jpeg", "image/png"];

/** What the API takes: identity only as an image. */
export const acceptedTypes = (type: PersonFileType) =>
  documentOfFile(type) ? IMAGES : ["application/pdf", ...IMAGES];

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

/** What can be told without sending it. */
export function fileProblem(type: PersonFileType, file: File): "tooLarge" | "wrongType" | null {
  // Some systems do not tell the type of the file.
  const mime = file.type || MIME_BY_EXTENSION[file.name.split(".").pop()!.toLowerCase()] || "";
  if (!acceptedTypes(type).includes(mime)) return "wrongType";
  return file.size > PERSON_FILE_MAX_MB * 1024 * 1024 ? "tooLarge" : null;
}
