/** Currencies that Avenia pays out by SWIFT, with the symbol and the decimals to show. */
const CURRENCIES: Record<string, { symbol: string; decimals: number } | undefined> = {
  USD: { symbol: "US$", decimals: 2 },
  EUR: { symbol: "€", decimals: 2 },
  GBP: { symbol: "£", decimals: 2 },
  CHF: { symbol: "CHF", decimals: 2 },
  CAD: { symbol: "CA$", decimals: 2 },
  AUD: { symbol: "A$", decimals: 2 },
  NZD: { symbol: "NZ$", decimals: 2 },
  JPY: { symbol: "¥", decimals: 0 },
  CNY: { symbol: "CN¥", decimals: 2 },
  HKD: { symbol: "HK$", decimals: 2 },
  SGD: { symbol: "S$", decimals: 2 },
  THB: { symbol: "฿", decimals: 2 },
  PHP: { symbol: "₱", decimals: 2 },
  IDR: { symbol: "Rp", decimals: 0 },
  INR: { symbol: "₹", decimals: 2 },
  KRW: { symbol: "₩", decimals: 0 },
};

export const payoutCurrencies = Object.keys(CURRENCIES);

const REAIS = { symbol: "R$", decimals: 2 };

/** The API calls the balance in reais BRL or BRLA. */
export const currencyFormat = (currency: string) =>
  currency === "BRL" || currency === "BRLA"
    ? REAIS
    : (CURRENCIES[currency] ?? { symbol: currency, decimals: 2 });

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, ".");

/**
 * Amount as the API gave it, with at least the decimals of the currency. It is
 * never rounded: the total on the screen is the one that the send accepts.
 */
export function formatAmount(value: string | number, currency: string): string {
  const { symbol, decimals } = currencyFormat(currency);
  const text = String(value);
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    const digits = { minimumFractionDigits: decimals, maximumFractionDigits: 20 };
    return `${symbol} ${Number(value).toLocaleString("pt-BR", digits)}`;
  }
  const [whole = "", fraction = ""] = text.replace("-", "").split(".");
  const cents = fraction.replace(/0+$/, "").padEnd(decimals, "0");
  return `${symbol} ${text.startsWith("-") ? "-" : ""}${group(whole)}${cents && `,${cents}`}`;
}

/**
 * Amount being typed, in the format "19.500,00". A point counts as the decimal
 * mark only where it cannot be one of ours: at the end, or in a pasted number.
 */
export function maskAmount(typed: string, decimals: number, previous = ""): string {
  let text = typed.replace(/[^\d.,]/g, "");
  if (text.includes(",") && text.endsWith(".")) text = text.slice(0, -1);
  const comma = text.lastIndexOf(",");
  const point = text.lastIndexOf(".");
  const single = (mark: string) => text.indexOf(mark) === text.lastIndexOf(mark);
  const afterPoint = text.length - point - 1;
  const pointIsDecimal =
    point > comma &&
    (comma >= 0 ||
      afterPoint === 0 ||
      (single(".") && afterPoint < 3 && (point > 3 || previous === "")));
  const mark = pointIsDecimal ? point : comma >= 0 && single(",") ? comma : -1;

  const digits = (part: string) => part.replace(/\D/g, "");
  const whole = digits(mark < 0 ? text : text.slice(0, mark)).replace(/^0+(?=\d)/, "");
  if (mark < 0 || decimals === 0) return group(whole);
  return `${group(whole) || "0"},${digits(text.slice(mark)).slice(0, decimals)}`;
}

/** `null` while there is no amount. */
export function amountToNumber(shown: string): number | null {
  const value = Number(shown.replaceAll(".", "").replace(",", "."));
  return value > 0 ? value : null;
}

/** What the network accepts: up to 35 plain letters, numbers, spaces and hyphens. */
export const REFERENCE_MAX = 35;
export const isReferenceValid = (text: string) =>
  text.length <= REFERENCE_MAX && /^[A-Za-z0-9 -]*$/.test(text);

export const intlLocale = (locale: string) => (locale === "pt" ? "pt-BR" : locale);

export function formatWhen(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(date);
}
