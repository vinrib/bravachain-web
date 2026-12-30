import { ApiError } from "@/lib/client-api";

/** Why a request did not work. Each one has its own text in `sendAbroad.errors`. */
export type FailureReason =
  | "insufficientBalance"
  | "quoteChanged"
  | "keyReused"
  | "documentNotReady"
  | "accountNotReady"
  | "purposeRequired"
  | "referenceInvalid"
  | "notAccepted"
  | "rateLimited"
  | "fileTooLarge"
  | "fileNotPdf"
  | "session"
  | "notEnabled"
  | "notFound"
  | "disabled"
  | "invalid"
  | "unavailable";

const BY_CODE: Record<string, FailureReason | undefined> = {
  INSUFFICIENT_BALANCE: "insufficientBalance",
  SWIFT_QUOTE_CHANGED: "quoteChanged",
  IDEMPOTENCY_KEY_REUSED: "keyReused",
  DOCUMENT_NOT_READY: "documentNotReady",
  SWIFT_PURPOSE_CODE_REQUIRED: "purposeRequired",
  PAYMENT_REFERENCE_INVALID: "referenceInvalid",
  AVENIA_SWIFT_REJECTED: "notAccepted",
  PROVIDER_RATE_LIMITED: "rateLimited",
  FILE_NOT_PDF: "fileNotPdf",
  FILE_TOO_LARGE: "fileTooLarge",
  feature_disabled: "disabled",
};

const BY_STATUS: Record<number, FailureReason | undefined> = {
  401: "session",
  403: "notEnabled",
  404: "notFound",
  412: "accountNotReady",
  413: "fileTooLarge",
  429: "rateLimited",
};

export function failureReason(error: unknown): FailureReason {
  if (!(error instanceof ApiError)) return "unavailable";
  return (
    BY_CODE[error.code ?? ""] ??
    BY_STATUS[error.status] ??
    (error.status < 500 ? "invalid" : "unavailable")
  );
}
