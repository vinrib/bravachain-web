/**
 * Shapes of `/v1/withdraw/swift/*`, as the API sends them. The parsers only
 * check what the screens rely on; nothing is computed here.
 */

export interface Availability {
  swiftUsdUnlocked?: boolean;
  usdUnlocked?: boolean;
  eurUnlocked?: boolean;
  brlUnlocked?: boolean;
}

export interface QuoteInput {
  outputCurrency: string;
  outputAmount: number;
  purposeCode?: string;
}

export interface FeeLine {
  label: string;
  amount: number;
  currency: string;
}

export interface Quote {
  outputCurrency: string;
  outputAmount: number;
  /** Total that leaves the balance, fees included. `null`: the API gave none. */
  inputAmount: number | null;
  purposeCodeBand: string | null;
  fees: FeeLine[];
  validForSeconds: number;
}

type LocalizedText = { pt?: string; en?: string; es?: string };

export interface PurposeCode {
  code: string;
  group: LocalizedText;
  description: LocalizedText;
}

export interface BeneficiaryBody {
  beneficiaryName: string;
  /** `company` or `individual`. */
  beneficiaryType: string;
  /** `iban` or `account_number`. */
  accountStandard: string;
  /** The one of the payment: with another one, the beneficiary is registered again. */
  currency: string;
  accountValue: string;
  bic: string;
  bankName: string;
  bankCountry: string;
  street: string;
  city: string;
  state?: string;
  postalCode?: string;
  country: string;
}

/** Body of the request that moves money. `maxDebitAmountBrl` is the total on the screen. */
export interface SendBody {
  outputCurrency: string;
  outputAmount: number;
  purposeCode: string;
  beneficiaryId: string;
  documentId: string;
  paymentReference?: string;
  maxDebitAmountBrl: number;
}

export interface Payout {
  id: string;
  /** PENDING | PROCESSING | COMPLETED | FAILED | RETURNED */
  status: string;
  outputCurrency: string;
  outputAmount: string;
  debitAmountBrl: string;
  purposeCode: string | null;
  beneficiaryId: string;
  documentId: string;
  paymentReference: string | null;
  fees: FeeLine[];
  message: string | null;
  createdAt: string;
  updatedAt: string;
}

function record(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
}

const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function parseFees(raw: unknown): FeeLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((line) => {
    const { label, amount, currency } = record(line);
    return typeof label === "string" && isAmount(amount) && typeof currency === "string"
      ? [{ label, amount, currency }]
      : [];
  });
}

/** `null` when it is not a quote. */
export function parseQuote(raw: unknown): Quote | null {
  const quote = record(raw);
  if (typeof quote.outputCurrency !== "string" || !isAmount(quote.outputAmount)) return null;
  return {
    outputCurrency: quote.outputCurrency,
    outputAmount: quote.outputAmount,
    inputAmount: isAmount(quote.inputAmount) && quote.inputAmount > 0 ? quote.inputAmount : null,
    purposeCodeBand:
      typeof quote.purposeCodeBand === "string" && quote.purposeCodeBand
        ? quote.purposeCodeBand
        : null,
    fees: parseFees(quote.fees),
    validForSeconds: isAmount(quote.validForSeconds) ? quote.validForSeconds : 0,
  };
}

/** Throws when there is no operation in it: then nobody can say what happened. */
export function parsePayout(raw: unknown): Payout {
  const payout = record(raw);
  if (typeof payout.id !== "string" || !payout.id || typeof payout.status !== "string") {
    throw new Error("unreadable payout");
  }
  return { ...(payout as unknown as Payout), fees: parseFees(payout.fees) };
}

export function parsePayouts(raw: unknown): Payout[] {
  const { items } = record(raw);
  if (!Array.isArray(items)) throw new Error("unreadable list of payouts");
  return items.map(parsePayout);
}

export function parsePurposeCodes(raw: unknown): PurposeCode[] {
  const { purposeCodes } = record(raw);
  if (!Array.isArray(purposeCodes)) throw new Error("unreadable list of purposes");
  return purposeCodes.flatMap((item) => {
    const { code, group, description } = record(item);
    return typeof code === "string" && code
      ? [{ code, group: record(group), description: record(description) }]
      : [];
  });
}
