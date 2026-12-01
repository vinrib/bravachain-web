import { ApiError } from "@/lib/client-api";

export const PENDING_VERIFICATION_EMAIL_KEY = "bc_pending_verification_email";

export const RESEND_UNIFORM_MESSAGE =
  "Se o e-mail estiver cadastrado e ainda não confirmado, enviaremos um novo link.";

export function savePendingVerificationEmail(email: string): void {
  if (typeof window === "undefined") return;
  const trimmed = email.trim();
  if (!trimmed) return;
  try {
    sessionStorage.setItem(PENDING_VERIFICATION_EMAIL_KEY, trimmed);
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions).
  }
}

export function readPendingVerificationEmail(): string {
  if (typeof window === "undefined") return "";
  try {
    return sessionStorage.getItem(PENDING_VERIFICATION_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

export function clearPendingVerificationEmail(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(PENDING_VERIFICATION_EMAIL_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export interface AuthErrorHandling {
  message: string;
  shouldResetCaptcha: boolean;
}

export function mapAuthError(err: unknown, fallback: string): AuthErrorHandling {
  if (err instanceof ApiError) {
    if (err.code === "CAPTCHA_INVALID") {
      return {
        message: "Verificação de segurança inválida. Refaça o captcha e tente novamente.",
        shouldResetCaptcha: true,
      };
    }
    if (err.code === "CAPTCHA_UNAVAILABLE" || err.status === 503) {
      return {
        message: "Não foi possível validar agora, tente novamente em instantes.",
        shouldResetCaptcha: false,
      };
    }
    if (err.status === 429) {
      return {
        message: "Muitas tentativas. Tente novamente em instantes.",
        shouldResetCaptcha: false,
      };
    }
    if (err.message) {
      return { message: err.message, shouldResetCaptcha: false };
    }
  }
  return { message: fallback, shouldResetCaptcha: false };
}

export function getTurnstileSiteKey(): string {
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";
}
