/**
 * Client-side access to the BFF. Screens call these — never the backend
 * directly. Requests carry the httpOnly session cookie automatically; no token
 * is ever handled in client JS.
 */
import type {
  LoginRequest,
  ForgotPasswordRequest,
  ResetPasswordRequest,
  MfaChallengeResponse,
} from "@bravachain/api-client";
import { endpoints } from "@bravachain/api-client";
import { MFA_ENROLLMENT_PATH } from "@/lib/mfa/routes";
import { shouldEnrollRedirect } from "@/lib/mfa/interceptor";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Machine-readable error code from the backend body, when present. */
    public code?: string,
    /** The whole body, not validated, for the errors that say more than a code. */
    public body: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function parseError(
  res: Response,
): Promise<{ message: string; code?: string; body: unknown }> {
  const body = (await res.json().catch(() => null)) as
    | { message?: string; code?: string }
    | null;
  return {
    message: body?.message ?? res.statusText,
    code: body?.code,
    body,
  };
}

/** Authenticated call to the backend via the BFF proxy (`/api/backend/...`). */
export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  // For FormData (multipart) let the browser set Content-Type with the boundary.
  const isMultipart = typeof FormData !== "undefined" && init.body instanceof FormData;
  const res = await fetch(`/api/backend${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.body && !isMultipart ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  if (!res.ok) {
    const { message, code, body } = await parseError(res);
    // Central interceptor: any authenticated admin call that comes back with
    // "MFA enrollment required" sends the user to the activation wizard, so no
    // individual screen has to handle it. Guarded against a redirect loop when
    // the wizard itself (or its own enroll calls) triggers the code.
    if (
      typeof window !== "undefined" &&
      shouldEnrollRedirect(res.status, code, window.location.pathname)
    ) {
      window.location.assign(`${MFA_ENROLLMENT_PATH}?required=1`);
    }
    throw new ApiError(res.status, message, code, body);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Calls a BFF auth route (`/api/auth/...`). */
async function authAction<T>(action: string, payload?: unknown): Promise<T> {
  const res = await fetch(`/api/auth/${action}`, {
    method: "POST",
    headers: payload ? { "Content-Type": "application/json" } : {},
    body: payload ? JSON.stringify(payload) : undefined,
  });
  if (!res.ok) {
    const { message, code } = await parseError(res);
    throw new ApiError(res.status, message, code);
  }
  return res.json() as Promise<T>;
}

/** Successful login result once any required second factor is satisfied. */
export interface LoginSuccess {
  ok: true;
  user: unknown;
}

export type LoginResult = LoginSuccess | MfaChallengeResponse;

/** True when the login response asks for a second factor instead of signing in. */
export function isMfaRequired(result: LoginResult): result is MfaChallengeResponse {
  return (result as MfaChallengeResponse).mfaRequired === true;
}

/**
 * Logs in. For an ADMIN account with MFA active the backend answers with an
 * `{ mfaRequired, mfaToken }` challenge (no session yet) — see {@link isMfaRequired};
 * every other account resolves to `{ ok: true, user }` exactly as before.
 */
export function login(credentials: LoginRequest) {
  return authAction<LoginResult>("login", credentials);
}

/**
 * Requests a password-reset e-mail. Resolves for any outcome the BFF treats as
 * success (which is every outcome except rate limiting) so the UI can show a
 * single state regardless of whether the account exists. Throws `ApiError`
 * with status 429 when rate-limited.
 */
export function forgotPassword(email: string) {
  const body: ForgotPasswordRequest = { email };
  return authAction<{ ok: true }>("forgot-password", body);
}

/**
 * Completes a password reset. Throws `ApiError` — status 400 means the link is
 * invalid/expired, 429 means rate-limited. The token stays in the argument and
 * is never logged.
 */
export function resetPassword(token: string, newPassword: string) {
  const body: ResetPasswordRequest = { token, newPassword };
  return authAction<{ ok: true }>("reset-password", body);
}

export function signup(payload: Record<string, unknown>) {
  return authAction<{ ok: true; authenticated: boolean; data: unknown }>(
    "signup",
    payload,
  );
}

export interface VerifyEmailResponse {
  verified: true;
  emailVerifiedAt?: string;
  message?: string;
}

export function verifyEmail(token: string) {
  return authAction<VerifyEmailResponse>("verify-email", { token });
}

export function resendVerification(email: string, captchaToken?: string) {
  const payload = captchaToken ? { email, captchaToken } : { email };
  return authAction<{ message: string }>("resend-verification", payload);
}

export interface AuthMeResponse {
  id?: string;
  email?: string;
  name?: string;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
  kycStatus?: string;
}

export function getMe() {
  return apiFetch<AuthMeResponse>(endpoints.auth.meV1);
}

export function logout() {
  return authAction<{ ok: true }>("logout");
}
