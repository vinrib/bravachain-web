/**
 * Manually-typed shapes for the inbound-remittance (Wire-In) endpoints. The
 * backend returns these (main), but the committed openapi.json does not type
 * them. Keep in sync with the backend; remove once the spec is regenerated.
 */

export type ReceiveMethod =
  | "USD_WIRE"
  | "USD_ACH"
  | "EUR_SEPA"
  | "USDT_TRON"
  | "USDT_EVM"
  | "USDC_EVM"
  | "USDC_TRON";

/** Methods exposed in the UI today. Crypto methods are intentionally hidden. */
export const UI_METHODS = ["USD_WIRE", "USD_ACH", "EUR_SEPA"] as const;
export type UiReceiveMethod = (typeof UI_METHODS)[number];

export interface CreateReceiveBody {
  method: ReceiveMethod;
  amount: number;
  /** Optional: defaults to the user's standing PIX key when omitted. */
  pixKey?: string;
}

/** Present only when the backend enables the fee breakdown. All values are strings. */
export interface FeeBreakdown {
  grossBrl: string;
  percentChargeBrl: string;
  fixedChargeBrl: string;
  totalChargeBrl: string;
  netEstimateBrl: string;
  effectiveRate: string;
}

export interface CreateReceiveResponse {
  ticketId: string;
  method: ReceiveMethod;
  inputCurrency: string;
  /** Raw Avenia payload — NOT for display. */
  depositInstructions?: unknown;
  estimatedBrl?: string;
  expiresAt?: string;
  markupFloatingFee?: unknown;
  totalFeePercent?: unknown;
  shareToken: string;
  shareTokenExpiresAt?: string;
  feeBreakdown?: FeeBreakdown;
}

export interface BankDetailsUSD {
  bankName: string;
  routingNumber: string;
  accountNumber: string;
  swiftCode: string;
  beneficiaryName: string;
  wireMemo: string;
}

export interface BankDetailsEUR {
  bankName: string;
  iban: string;
  bic: string;
  beneficiaryName: string;
  wireMemo: string;
}

export type BankDetails = BankDetailsUSD | BankDetailsEUR;

export interface Instructions {
  type: "BANK_TRANSFER";
  method: ReceiveMethod;
  methodLabel: string;
  ticketId: string;
  amount: string | number;
  currency: string;
  bankDetails: BankDetails;
  settlementTime?: string;
  instructions: string[];
  /** Non-null while Avenia hasn't confirmed the dedicated account. */
  warning: string | null;
}

export interface Exporter {
  displayName: string;
  /** May be a raw S3 key today; only render when it starts with "https://". */
  logoUrl: string | null;
  country?: string;
}

/** Public /pay/:shareToken payload: instructions + exporter branding. */
export interface PublicInstructions extends Instructions {
  exporter: Exporter;
  createdAt?: string;
}

export interface ReceiveStatus {
  ticketId: string;
  method: ReceiveMethod;
  status: string;
  /** Raw Avenia payload — NOT for display. */
  depositInstructions?: unknown;
  estimatedBrl?: string;
  providerStatus?: string;
  /** ACAM (API 24/25) — always returned by GET /v1/receive/:ticketId/status. */
  purposeCode?: PurposeCodeInfo;
}

/** ACAM value band determined exclusively by Avenia (never computed on the frontend). */
export type PurposeCodeBand = "UP_TO_50K" | "ABOVE_50K";

/** Derived client-facing status for an operation's BCB purpose code. */
export type PurposeCodeStatus = "AWAITING" | "INFORMED" | "NOT_APPLICABLE";

/** Valid query-filter values accepted by GET /v1/receive/purpose-codes. */
export type PurposeCodeQueueStatus = "AWAITING" | "INFORMED";

export interface PurposeCodeInfo {
  status: PurposeCodeStatus;
  code: string | null;
  description: string | null;
  band: PurposeCodeBand | string | null;
  informedAt: string | null;
}

export interface PurposeCodeLocalizedText {
  pt?: string;
  en?: string;
  es?: string;
}

/** One entry returned verbatim by GET /v1/purpose-codes (Avenia catalog). */
export interface PurposeCodeCatalogItem {
  code: string;
  group: PurposeCodeLocalizedText;
  description: PurposeCodeLocalizedText;
  bands: string[];
}

export interface PurposeCodeCatalogResponse {
  purposeCodes: PurposeCodeCatalogItem[];
}

/** One row returned by GET /v1/receive/purpose-codes. */
export interface ReceivePurposeCodeItem {
  ticketId: string;
  currency: string | null;
  usdAmount: number | null;
  createdAt: string;
  purposeCode: PurposeCodeInfo;
}

export interface ReceivePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ReceivePurposeCodeListResponse {
  items: ReceivePurposeCodeItem[];
  pagination: ReceivePagination;
}

export interface InformPurposeCodeBody {
  purposeCode: string;
}

export interface InformPurposeCodeResponse {
  ticketId: string;
  status: "INFORMED";
  purposeCode: PurposeCodeInfo;
  ticket: Record<string, unknown>;
}

export interface PixKeyResponse {
  pixKey: string | null;
  message?: string;
}

/** A dedicated inbound bank account (GET /v1/receive/accounts). */
export interface DedicatedAccount {
  currency: "USD" | "EUR";
  bankName?: string;
  beneficiaryName?: string;
  accountNumber?: string;
  routingNumber?: string;
  iban?: string;
  swift?: string;
  reference?: string;
  confirmedAt?: string;
  /** "CHECKING" | "SAVINGS" | other raw values from the backend. */
  accountType?: string;
  bankAddress?: string;
  beneficiaryAddress?: string;
  paymentRail?: string;
}

export interface AccountsResponse {
  accounts: DedicatedAccount[];
  /** Currencies whose dedicated account is still being set up. */
  pendingCurrencies: string[];
}
