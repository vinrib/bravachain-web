import { NextResponse } from "next/server";
import { backendResendVerification } from "@/lib/auth/backend";

const UNIFORM_MESSAGE =
  "Se o e-mail estiver cadastrado e ainda não confirmado, enviaremos um novo link.";

/**
 * BFF: resend e-mail verification link.
 *
 * Privacy contract: always returns 200 with a uniform message so callers cannot
 * enumerate registered accounts, except for captcha errors (400/503) and rate
 * limiting (429), which reveal no account existence.
 */
export async function POST(request: Request) {
  let email = "";
  let captchaToken: string | undefined;
  try {
    const body = (await request.json()) as {
      email?: unknown;
      captchaToken?: unknown;
    };
    if (typeof body?.email === "string") email = body.email.trim();
    if (typeof body?.captchaToken === "string" && body.captchaToken.trim()) {
      captchaToken = body.captchaToken.trim();
    }
  } catch {
    // Malformed body -> uniform response below.
  }

  if (email) {
    const { ok, status, body } = await backendResendVerification(email, captchaToken);
    if (!ok) {
      const errBody = body as { message?: string; code?: string } | null;
      if (status === 429) {
        return NextResponse.json(
          {
            message: errBody?.message ?? "Muitas solicitações. Tente novamente em instantes.",
            code: errBody?.code,
          },
          { status: 429 },
        );
      }
      if (
        (status === 400 && errBody?.code === "CAPTCHA_INVALID") ||
        (status === 503 && errBody?.code === "CAPTCHA_UNAVAILABLE")
      ) {
        return NextResponse.json(
          { message: errBody.message ?? "Não foi possível validar a verificação.", code: errBody.code },
          { status },
        );
      }
    }
  }

  return NextResponse.json({ message: UNIFORM_MESSAGE }, { status: 200 });
}
