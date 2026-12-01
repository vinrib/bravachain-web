import { NextResponse } from "next/server";
import { backendVerifyEmail } from "@/lib/auth/backend";
import { getAccessToken } from "@/lib/auth/session";

/**
 * BFF: verify e-mail with a one-time token from the confirmation link.
 * Forwards Authorization: Bearer when the user already has a session cookie.
 * The token is never logged.
 */
export async function POST(request: Request) {
  let token = "";
  try {
    const body = (await request.json()) as { token?: unknown };
    if (typeof body?.token === "string") token = body.token.trim();
  } catch {
    return NextResponse.json(
      { message: "Link inválido ou expirado.", code: "EMAIL_VERIFICATION_TOKEN_INVALID" },
      { status: 400 },
    );
  }

  if (!token) {
    return NextResponse.json(
      { message: "Link inválido ou expirado.", code: "EMAIL_VERIFICATION_TOKEN_INVALID" },
      { status: 400 },
    );
  }

  const accessToken = await getAccessToken();
  const { ok, status, body } = await backendVerifyEmail(token, accessToken);

  if (ok) {
    const data = (body ?? {}) as {
      verified?: boolean;
      emailVerifiedAt?: string;
      message?: string;
    };
    return NextResponse.json(
      {
        verified: data.verified ?? true,
        emailVerifiedAt: data.emailVerifiedAt,
        message: data.message ?? "E-mail confirmado com sucesso.",
      },
      { status: 200 },
    );
  }

  const errBody = body as { message?: string; code?: string } | null;
  if (status === 429) {
    return NextResponse.json(
      {
        message: errBody?.message ?? "Muitas tentativas. Tente novamente em instantes.",
        code: errBody?.code,
      },
      { status: 429 },
    );
  }

  if (status === 401) {
    return NextResponse.json(
      {
        message: errBody?.message ?? "Sessão inválida ou expirada.",
        code: errBody?.code,
      },
      { status: 401 },
    );
  }

  return NextResponse.json(
    {
      message: errBody?.message ?? "Link inválido ou expirado.",
      code: errBody?.code ?? "EMAIL_VERIFICATION_TOKEN_INVALID",
    },
    { status: status || 400 },
  );
}
