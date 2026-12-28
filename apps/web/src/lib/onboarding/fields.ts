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
  | "tooLong"
  | "cpf"
  | "percent"
  | "phone"
  | "farDate";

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

// --- CPF --------------------------------------------------------------------

const bareCpf = (text: string) => text.replace(/\D/g, "");

function cpfDigit(cpf: string, length: number): number {
  let sum = 0;
  for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
  return ((sum * 10) % 11) % 10;
}

function isCpf(cpf: string): boolean {
  return (
    /^\d{11}$/.test(cpf) &&
    !/^(.)\1{10}$/.test(cpf) &&
    cpfDigit(cpf, 9) === Number(cpf[9]) &&
    cpfDigit(cpf, 10) === Number(cpf[10])
  );
}

const maskCpf = (text: string) =>
  punctuate(bareCpf(text).slice(0, 11), { 3: ".", 6: ".", 9: "-" });

export const cpfRule: FieldRule<string> = rule(
  (text) => (isCpf(bareCpf(text)) ? ok(bareCpf(text)) : fail("cpf")),
  {
    mask: maskCpf,
    format: (value) => (bareCpf(value).length === 11 ? maskCpf(value) : value),
  },
);

/** Enough to recognize the CPF, not to copy it. One that is not whole is not shown. */
export function hiddenCpf(value: string): string {
  const cpf = bareCpf(value);
  return cpf.length === 11 ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : "***";
}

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

/** Calendar months; the end of a shorter month stands for the days it lacks. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const index = month - 1 + months;
  const nextYear = year + Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth));
  return [nextYear, nextMonth, nextDay].map((part) => String(part).padStart(2, "0")).join("-");
}

/** Civil date: text all the way, so no time zone can move it. */
const civilDateRule = (check: (date: string) => FieldErrorKey | null): FieldRule<string> =>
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
      const wrong = check(date);
      return wrong ? fail(wrong) : ok(date);
    },
    {
      format: (value) => value.split("-").reverse().join("/"),
      mask: (text) => punctuate(text.replace(/\D/g, "").slice(0, 8), { 2: "/", 4: "/" }),
    },
  );

export const dateRule = (today: string): FieldRule<string> =>
  civilDateRule((date) => (date > today ? "futureDate" : null));

/** Years after the current one that the API takes. */
const EXPIRY_YEARS_AHEAD = 30;

/** An expired document is still a date: what to do about it is up to the API. */
export const expiryDateRule = (today: string): FieldRule<string> =>
  civilDateRule((date) =>
    Number(date.slice(0, 4)) > Number(today.slice(0, 4)) + EXPIRY_YEARS_AHEAD ? "farDate" : null,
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

/** From any country, so it is kept as typed. */
export const phoneRule: FieldRule<string> = rule((text) => {
  const digits = text.replace(/\D/g, "").length;
  const fits = /^\+?[\d\s().-]+$/.test(text) && digits >= 8 && digits <= 15 && text.length <= 32;
  return fits ? ok(text) : fail("phone");
});

/** Decimal text with a point, whatever the language of the screen. */
export function percentRule(locale: string): FieldRule<string> {
  const { decimal } = separators(locale);
  return rule(
    (text) => {
      const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(text);
      if (!match) return fail("percent");
      const hundredths = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
      if (hundredths === 0 || hundredths > 10_000) return fail("percent");
      return ok(bareDecimal(`${Number(match[1])}${match[2] ? `.${match[2]}` : ""}`));
    },
    { format: (value) => bareDecimal(value).replace(".", decimal) },
  );
}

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
