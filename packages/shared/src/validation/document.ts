/**
 * Brazilian document (CPF / CNPJ) validation.
 * Pure functions — no DOM, no Node APIs — so they run unchanged in the
 * Next.js web app and the future React Native app.
 */
import { CNPJ_CANONICAL_RE, isValidCNPJ, normalizeCnpj } from "./cnpj";

export { CNPJ_CANONICAL_RE, isValidCNPJ, normalizeCnpj };

export type DocumentKind = "cpf" | "cnpj";

/** Strips every non-digit character. */
export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Detects whether a document input represents a CPF or a CNPJ:
 * strips mask characters (".", "/", "-", spaces); if any letter is present
 * it is always a CNPJ (including inputs like 11 digits + 3 letters);
 * otherwise <= 11 digits is a CPF and > 11 digits is a CNPJ.
 */
export function detectDocumentKind(value: string): DocumentKind {
  const normalized = normalizeCnpj(value);
  if (/[A-Z]/.test(normalized)) return "cnpj";
  return onlyDigits(normalized).length <= 11 ? "cpf" : "cnpj";
}

/**
 * Validates a CPF (individual taxpayer registry) using the official
 * check-digit algorithm. Accepts formatted or unformatted input.
 */
export function isValidCPF(input: string): boolean {
  const cpf = onlyDigits(input);
  if (cpf.length !== 11) return false;
  // Reject known invalid sequences (all same digit).
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  const digits = cpf.split("").map(Number);

  const checkDigit = (length: number): number => {
    let sum = 0;
    for (let i = 0; i < length; i++) {
      sum += digits[i]! * (length + 1 - i);
    }
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };

  return checkDigit(9) === digits[9] && checkDigit(10) === digits[10];
}

/** True when the input is a valid CPF or CNPJ (numeric or alphanumeric). */
export function isValidCpfCnpj(input: string): boolean {
  return detectDocumentKind(input) === "cnpj" ? isValidCNPJ(input) : isValidCPF(input);
}
