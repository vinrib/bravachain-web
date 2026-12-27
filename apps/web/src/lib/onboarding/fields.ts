/**
 * How each field of the company registration is typed, checked and stored. Only
 * the format is checked here: no answer is judged.
 */

export type FieldErrorKey =
  | "cnpj"
  | "date"
  | "futureDate"
  | "postalCode"
  | "email"
  | "integer"
  | "tooMany"
  | "naics"
  | "cents"
  | "zero"
  | "amountMax"
  | "tooLong";

export interface FieldError {
  key: FieldErrorKey;
  /** The limit, ready to be shown. */
  max?: string;
}

/** `null` is an empty field, which can always be stored. */
export type Parsed<V> = { ok: true; value: V | null } | { ok: false; error: FieldError };

export interface FieldRule<V> {
  /** Stored value -> what is shown. */
  format: (value: V) => string;
  /** What is shown -> value to store. */
  parse: (text: string) => Parsed<V>;
  /** Punctuation put while typing. */
  mask?: (text: string, pasted: boolean) => string;
}

const ok = <V>(value: V | null): Parsed<V> => ({ ok: true, value });
const fail = (key: FieldErrorKey, max?: string): Parsed<never> => ({
  ok: false,
  error: { key, max },
});

/** Spaces around the text never count: the API counts without them. */
function rule<V>(
  parse: (trimmed: string) => Parsed<V>,
  rest: Partial<FieldRule<V>> = {},
): FieldRule<V> {
  return {
    format: String,
    ...rest,
    parse: (text) => (text.trim() ? parse(text.trim()) : ok<V>(null)),
  };
}

export const textRule = (max: number): FieldRule<string> =>
  rule((text) => (text.length > max ? fail("tooLong", String(max)) : ok(text)));

// --- CNPJ -------------------------------------------------------------------

function cnpjDigit(cnpj: string, length: number): number {
  let sum = 0;
  let weight = length - 7;
  for (let i = 0; i < length; i++) {
    sum += (cnpj.charCodeAt(i) - 48) * weight;
    weight = weight === 2 ? 9 : weight - 1;
  }
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

/** Numeric or alphanumeric CNPJ, without punctuation and in capitals. */
function isCnpj(cnpj: string): boolean {
  return (
    /^[A-Z0-9]{12}\d{2}$/.test(cnpj) &&
    !/^(.)\1{13}$/.test(cnpj) &&
    cnpjDigit(cnpj, 12) === Number(cnpj[12]) &&
    cnpjDigit(cnpj, 13) === Number(cnpj[13])
  );
}

const bareCnpj = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Puts each separator before the character at its position. */
function punctuate(text: string, separators: Record<number, string>): string {
  return [...text].map((char, index) => (separators[index] ?? "") + char).join("");
}

const maskCnpj = (text: string) =>
  punctuate(bareCnpj(text).slice(0, 14), { 2: ".", 5: ".", 8: "/", 12: "-" });

export const cnpjRule: FieldRule<string> = rule(
  (text) => {
    const cnpj = bareCnpj(text);
    return isCnpj(cnpj) ? ok(cnpj) : fail("cnpj");
  },
  {
    mask: maskCnpj,
    format: (value) => (bareCnpj(value).length === 14 ? maskCnpj(value) : value),
  },
);

// --- Date -------------------------------------------------------------------

/** Today's civil date, YYYY-MM-DD, wherever the browser is. */
export function todayInSaoPaulo(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Civil date: text all the way, so no time zone can move it. */
export const dateRule = (today: string): FieldRule<string> =>
  rule(
    (text) => {
      const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
      if (!match) return fail("date");
      const [, day, month, year] = match as unknown as [string, string, string, string];
      const exists =
        Number(year) >= 1000 &&
        Number(month) >= 1 &&
        Number(month) <= 12 &&
        Number(day) >= 1 &&
        Number(day) <= daysInMonth(Number(year), Number(month));
      if (!exists) return fail("date");
      const date = `${year}-${month}-${day}`;
      return date > today ? fail("futureDate") : ok(date);
    },
    {
      format: (value) => value.split("-").reverse().join("/"),
      mask: (text) => punctuate(text.replace(/\D/g, "").slice(0, 8), { 2: "/", 4: "/" }),
    },
  );

// --- Codes, contact and numbers ---------------------------------------------

/** 8 digits in Brazil, stored without the hyphen; free text elsewhere. */
export function postalCodeRule(country: string): FieldRule<string> {
  if (country !== "BR") return textRule(32);
  const mask = (text: string) => punctuate(text.replace(/\D/g, "").slice(0, 8), { 5: "-" });
  return rule(
    (text) => (/^\d{5}-?\d{3}$/.test(text) ? ok(text.replace("-", "")) : fail("postalCode")),
    { mask, format: (value) => (/^\d{8}$/.test(value) ? mask(value) : value) },
  );
}

export const emailRule: FieldRule<string> = rule((text) => {
  if (text.length > 254) return fail("tooLong", "254");
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/.test(text) ? ok(text) : fail("email");
});

const EMPLOYEES_MAX = 10_000_000;

export const countRule: FieldRule<number> = rule((text) => {
  if (!/^\d+$/.test(text)) return fail("integer");
  return Number(text) > EMPLOYEES_MAX ? fail("tooMany") : ok(Number(text));
});

export const naicsRule: FieldRule<string> = rule(
  (text) => (/^\d{6}$/.test(text) ? ok(text) : fail("naics")),
  { mask: (text) => text.replace(/\D/g, "").slice(0, 6) },
);

// --- Amounts in dollars -----------------------------------------------------

/** Number.MAX_SAFE_INTEGER, the limit of the API. */
const AMOUNT_MAX = "9007199254740991";

const separators = (locale: string) =>
  locale === "en" ? { group: ",", decimal: "." } : { group: ".", decimal: "," };

/** Same amount written in another way ("1.5" and "1.50"). */
const bareDecimal = (value: string) => (value.includes(".") ? value.replace(/\.?0+$/, "") : value);

/**
 * Whole dollars, as text all the way: a float would round the large ones. An
 * amount already stored with cents is shown with them and stays valid as it is.
 */
export function amountRule({
  locale,
  min,
  stored,
}: {
  locale: string;
  min: 0 | 1;
  stored: string | null;
}): FieldRule<string> {
  const { group, decimal } = separators(locale);
  const groupThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, group);
  const format = (value: string) => {
    const [whole = "", cents] = bareDecimal(value).split(".");
    return groupThousands(whole) + (cents ? decimal + cents.padEnd(2, "0") : "");
  };

  return rule(
    (text) => {
      const [whole = "", ...cents] = text.split(group).join("").split(decimal);
      if (cents.length > 0) {
        const typed = bareDecimal(`${whole}.${cents.join("")}`);
        return stored !== null && typed === bareDecimal(stored) ? ok(stored) : fail("cents");
      }
      if (!/^\d+$/.test(whole)) return fail("integer");
      const amount = whole.replace(/^0+(?=\d)/, "");
      // Same length: comparing the text is comparing the numbers.
      if (
        amount.length > AMOUNT_MAX.length ||
        (amount.length === AMOUNT_MAX.length && amount > AMOUNT_MAX)
      ) {
        return fail("amountMax", groupThousands(AMOUNT_MAX));
      }
      return amount === "0" && min > 0 ? fail("zero") : ok(amount);
    },
    {
      format,
      mask: (text, pasted) => {
        let source = text;
        // Pasted "2400000.50" where "." groups thousands: these are cents, not digits.
        const tail = source.slice(source.lastIndexOf(group) + 1);
        if (pasted && source.includes(group) && !source.includes(decimal) && /^\d{1,2}$/.test(tail)) {
          source = source.slice(0, -tail.length - 1) + decimal + tail;
        }
        const at = source.indexOf(decimal);
        const digits = (part: string) => part.replace(/\D/g, "");
        const whole = digits(at < 0 ? source : source.slice(0, at)).replace(/^0+(?=\d)/, "");
        return groupThousands(whole) + (at < 0 ? "" : decimal + digits(source.slice(at)));
      },
    },
  );
}

// --- Caret ------------------------------------------------------------------

const isTyped = (char: string) => /[A-Za-z0-9]/.test(char);

/** Applies the mask, keeping the caret after the same typed character. */
export function maskText(
  { mask }: Pick<FieldRule<never>, "mask">,
  text: string,
  caret: number,
  pasted: boolean,
): { text: string; caret: number } {
  if (!mask) return { text, caret };
  const masked = mask(text, pasted);
  // Counted from the end, as what is after the caret is what did not change.
  let after = [...text.slice(caret)].filter(isTyped).length;
  let position = masked.length;
  if (after > 0) {
    while (position > 0 && after > 0) {
      position -= 1;
      if (isTyped(masked[position]!)) after -= 1;
    }
    // Before the separator, or Backspace would only ever remove it.
    while (position > 0 && !isTyped(masked[position - 1]!)) position -= 1;
  }
  return { text: masked, caret: position };
}
