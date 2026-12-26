// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import { ApiError } from "@/lib/client-api";

const replaceMock = vi.fn();
const refreshMock = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: replaceMock,
    refresh: refreshMock,
    push: vi.fn(),
  }),
  useSearchParams: () => mockSearchParams,
}));

const signupMock = vi.fn();
const verifyEmailMock = vi.fn();
const resendVerificationMock = vi.fn();
const apiFetchMock = vi.fn();
const logoutMock = vi.fn();

vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return {
    ...actual,
    signup: (...args: unknown[]) => signupMock(...args),
    verifyEmail: (...args: unknown[]) => verifyEmailMock(...args),
    resendVerification: (...args: unknown[]) => resendVerificationMock(...args),
    apiFetch: (...args: unknown[]) => apiFetchMock(...args),
    logout: (...args: unknown[]) => logoutMock(...args),
  };
});

vi.mock("@/lib/hooks", () => ({
  useKycState: () => ({
    data: { status: "not_started" },
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

import { RegisterForm } from "@/components/auth/register-form";
import { VerifyEmailView } from "@/components/auth/verify-email-view";
import { ConfirmEmailScreen } from "@/components/auth/confirm-email-screen";
import { VerificationPanel as Panel } from "@/components/kyc/verification-panel";
import { useKycState } from "@/lib/hooks";

/** The panel gets the status read from its screen. */
const PanelWithStatus = () => <Panel kyc={useKycState()} />;
const VerificationPanel = () => (
  <NextIntlClientProvider locale="pt" messages={pt}>
    <PanelWithStatus />
  </NextIntlClientProvider>
);

describe("Web 16 — Email verification, resend, Turnstile, and on-demand KYB", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    mockSearchParams = new URLSearchParams();
  });

  afterEach(() => {
    cleanup();
  });

  it("redirects to /confirmar-email after signup when emailVerificationRequired is true", async () => {
    signupMock.mockResolvedValue({
      ok: true,
      authenticated: true,
      data: {
        emailVerified: false,
        emailVerificationRequired: true,
        kycUrl: null,
        basicCompanyDataUrl: null,
        authorizedRepresentativeUrl: null,
      },
    });

    render(<RegisterForm />);

    fireEvent.change(screen.getByLabelText("Razão social"), {
      target: { value: "Exportadora Exemplo Ltda" },
    });
    fireEvent.change(screen.getByLabelText("CNPJ"), {
      target: { value: "11.222.333/0001-81" },
    });
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "contato@exemplo.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "SenhaForte123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/confirmar-email");
    });
  });

  it("shows invalid/expired link message on /verify-email when token is invalid", async () => {
    mockSearchParams = new URLSearchParams("token=invalid-token-sample");
    verifyEmailMock.mockRejectedValue(
      new ApiError(400, "Invalid token", "EMAIL_VERIFICATION_TOKEN_INVALID"),
    );

    render(<VerifyEmailView />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Link inválido ou expirado" })).toBeTruthy();
    });
    expect(screen.getByRole("link", { name: "Reenviar e-mail de confirmação" })).toBeTruthy();
  });

  it("shows neutral non-enumerating message when resending verification email", async () => {
    resendVerificationMock.mockResolvedValue({
      message: "Se o e-mail estiver cadastrado e ainda não confirmado, enviaremos um novo link.",
    });

    render(<ConfirmEmailScreen initialEmail="usuario@exemplo.com" />);

    fireEvent.click(screen.getByRole("button", { name: "Reenviar e-mail" }));

    await waitFor(() => {
      const status = screen.getByRole("status");
      expect(status.textContent).toContain(
        "Se o e-mail estiver cadastrado e ainda não confirmado, enviaremos um novo link.",
      );
    });
  });

  it("redirects back to /confirmar-email on 403 EMAIL_NOT_VERIFIED when starting KYB", async () => {
    apiFetchMock
      .mockResolvedValueOnce({ name: "Exportadora Exemplo", email: "contato@exemplo.com" })
      .mockRejectedValueOnce(new ApiError(403, "Email not verified", "EMAIL_NOT_VERIFIED"));

    render(<VerificationPanel />);

    fireEvent.click(screen.getByRole("button", { name: /Iniciar verificação da conta/i }));

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/confirmar-email?reason=email_not_verified");
    });
  });
});
