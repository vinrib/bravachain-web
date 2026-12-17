/**
 * Brazilian CNPJ validation and normalization (numeric and alphanumeric).
 *
 * Since 2026-07-31 (IN RFB 2.229/2024), a CNPJ has 14 canonical characters:
 * the first 12 are A-Z or 0-9, and the last 2 are numeric check digits (0-9).
 * Each character's check-digit value is `charCodeAt(0) - 48` (0-9 -> 0..9,
 * A-Z -> 17..42), verified with modulo-11 weights 5..2,9..2 (1st DV) and
 * 6..2,9..2 (2nd DV).
 */

export const CNPJ_CANONICAL_RE = /^[A-Z0-9]{12}\d{2}$/;
const ALL_SAME_RE = /^([A-Z0-9])\1{13}$/;

/**
 * Normalizes a CNPJ to canonical form: removes ".", "/", "-" and whitespace,
 * and converts letters to uppercase. Does not strip other punctuation so
 * validation can reject unexpected characters.
 */
export function normalizeCnpj(value: string): string {
  return value.replace(/[./\-\s]/g, "").toUpperCase();
}

/**
 * Validates a CNPJ (numeric or alphanumeric) using the official Receita Federal
 * check-digit algorithm. Accepts masked or canonical input.
 */
export function isValidCNPJ(input: string): boolean {
  const cnpj = normalizeCnpj(input);
  if (!CNPJ_CANONICAL_RE.test(cnpj)) return false;
  if (ALL_SAME_RE.test(cnpj)) return false;

  const values = Array.from(cnpj, (ch) => ch.charCodeAt(0) - 48);

  const checkDigit = (length: number): number => {
    // Weights run 5..2 then 9..2 for the first digit, 6..2 then 9..2 for the second.
    let weight = length - 7;
    let sum = 0;
    for (let i = 0; i < length; i++) {
      sum += values[i]! * weight;
      weight = weight === 2 ? 9 : weight - 1;
    }
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };

  return checkDigit(12) === values[12] && checkDigit(13) === values[13];
}
