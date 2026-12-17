import {
  CNPJ_CANONICAL_RE,
  detectDocumentKind,
  normalizeCnpj,
  onlyDigits,
} from "../validation/document";

/** Masks a CPF as 000.000.000-00, progressively as the user types. */
export function formatCPF(value: string): string {
  return onlyDigits(value)
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
}

/**
 * Masks a CNPJ (numeric or alphanumeric) as XX.XXX.XXX/XXXX-XX progressively
 * as the user types: keeps uppercase [A-Z0-9], max 14 characters, with
 * positions 13 and 14 restricted to digits only.
 */
export function formatCNPJ(value: string): string {
  const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const base = raw.slice(0, 12);
  const dv = raw.slice(12).replace(/\D/g, "").slice(0, 2);
  const clean = base + dv;

  if (clean.length <= 2) return clean;
  if (clean.length <= 5) return `${clean.slice(0, 2)}.${clean.slice(2)}`;
  if (clean.length <= 8) return `${clean.slice(0, 2)}.${clean.slice(2, 5)}.${clean.slice(5)}`;
  if (clean.length <= 12) {
    return `${clean.slice(0, 2)}.${clean.slice(2, 5)}.${clean.slice(5, 8)}/${clean.slice(8)}`;
  }
  return `${clean.slice(0, 2)}.${clean.slice(2, 5)}.${clean.slice(5, 8)}/${clean.slice(8, 12)}-${clean.slice(12)}`;
}

/**
 * Formats a CNPJ (numeric or alphanumeric) for display as XX.XXX.XXX/XXXX-XX.
 * Out-of-pattern inputs are returned intact with surrounding whitespace trimmed.
 */
export function formatCNPJDisplay(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "";
  const normalized = normalizeCnpj(trimmed);
  if (!CNPJ_CANONICAL_RE.test(normalized)) return trimmed;
  return formatCNPJ(normalized);
}

/** Masks whichever of CPF/CNPJ the document shape implies. */
export function formatCpfCnpj(value: string): string {
  return detectDocumentKind(value) === "cnpj" ? formatCNPJ(value) : formatCPF(value);
}
