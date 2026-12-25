// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { ApiError } from "@/lib/client-api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("token=sample"),
}));

const apiFetchMock = vi.fn();
const signupMock = vi.fn();

vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return {
    ...actual,
    apiFetch: (...args: unknown[]) => apiFetchMock(...args),
    signup: (...args: unknown[]) => signupMock(...args),
    verifyEmail: () => Promise.resolve({ verified: true, message: "E-mail confirmado." }),
  };
});

import { VerificationPanel } from "@/components/kyc/verification-panel";
import { VerifyEmailView } from "@/components/auth/verify-email-view";
import { RegisterForm } from "@/components/auth/register-form";
import KycRetornoPage from "@/app/(dashboard)/cadastro/retorno/page";

const RAW = "Nenhum provedor de KYC configurado. Defina PAYMENT_PROVIDER=avenia.";

/** Serves the BFF calls: each `/kyc/status` read takes the next value in line. */
function serve({ statuses, submit }: { statuses: unknown[]; submit?: unknown }) {
  let reads = 0;
  apiFetchMock.mockImplementation((path: string) => {
    if (path === "/kyc/status") {
      const next = statuses[Math.min(reads++, statuses.length - 1)];
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    }
    if (path === "/kyc/submit") {
      return submit instanceof Error ? Promise.reject(submit) : Promise.resolve(submit);
    }
    return Promise.resolve({ name: "Exportadora Exemplo" });
  });
}

const statusReads = () => apiFetchMock.mock.calls.filter(([p]) => p === "/kyc/status").length;

async function startFromPanel(button: RegExp) {
  render(<VerificationPanel />);
  fireEvent.click(await screen.findByRole("button", { name: button }));
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});
afterEach(cleanup);

describe("KYC submit response", () => {
  it("re-reads the status instead of overriding it when the response has no links nor status", async () => {
    serve({
      statuses: [{ localKycStatus: "REJECTED" }],
      submit: { attemptId: "" },
    });

    await startFromPanel(/Tentar novamente/);

    await waitFor(() => expect(statusReads()).toBe(2));
    expect(await screen.findByText("Verificação não aprovada")).toBeTruthy();
    expect(screen.queryByText("Verificação necessária")).toBeNull();
  });

  it("treats an unrecognized status without links the same way", async () => {
    serve({
      statuses: [{ localKycStatus: "REJECTED" }, { localKycStatus: "APPROVED" }],
      submit: { status: "SOMETHING_ELSE", attemptId: "" },
    });

    await startFromPanel(/Tentar novamente/);

    expect(await screen.findByText("Verificação aprovada")).toBeTruthy();
  });

  it("shows approved for ready + APPROVED with an empty attemptId", async () => {
    serve({
      statuses: [{ localKycStatus: "NOT_SUBMITTED" }],
      submit: { ready: true, localKycStatus: "APPROVED", attemptId: "" },
    });

    await startFromPanel(/Iniciar verificação da conta/);

    expect(await screen.findByText("Verificação aprovada")).toBeTruthy();
    expect(statusReads()).toBe(1);
  });

  it("still shows pending when the response carries a link", async () => {
    serve({
      statuses: [{ localKycStatus: "NOT_SUBMITTED" }],
      submit: { kycUrl: "https://example.test/kyc", attemptId: "a1" },
    });

    await startFromPanel(/Iniciar verificação da conta/);

    expect(await screen.findByText("Verificação pendente")).toBeTruthy();
    expect(statusReads()).toBe(1);
  });
});

describe("KYC flow never shows the API message", () => {
  const apiError = () => new ApiError(503, RAW);
  const rawText = () => screen.queryByText(/PAYMENT_PROVIDER/);

  it("verification panel: submit error", async () => {
    serve({ statuses: [{ localKycStatus: "NOT_SUBMITTED" }], submit: apiError() });

    await startFromPanel(/Iniciar verificação da conta/);

    expect(await screen.findByText("Não foi possível iniciar a verificação.")).toBeTruthy();
    expect(rawText()).toBeNull();
  });

  it("verification panel: status load error", async () => {
    serve({ statuses: [apiError()] });

    render(<VerificationPanel />);

    expect(
      await screen.findByText("Não foi possível carregar o status da verificação."),
    ).toBeTruthy();
    expect(rawText()).toBeNull();
  });

  it("return page: status load error", async () => {
    serve({ statuses: [apiError()] });

    render(<KycRetornoPage />);

    expect(
      await screen.findByText("Não foi possível carregar o status da verificação."),
    ).toBeTruthy();
    expect(rawText()).toBeNull();
  });

  it("e-mail confirmed screen: submit error", async () => {
    serve({ statuses: [], submit: apiError() });

    render(<VerifyEmailView />);
    fireEvent.click(await screen.findByRole("button", { name: /Iniciar verificação/ }));

    expect(
      await screen.findByText("Não foi possível iniciar a verificação da conta."),
    ).toBeTruthy();
    expect(rawText()).toBeNull();
  });
});

describe("Signup form", () => {
  it("keeps showing the actionable API message", async () => {
    signupMock.mockRejectedValue(new ApiError(409, "CNPJ já cadastrado."));

    render(<RegisterForm />);
    const fill = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fill("Razão social", "Exportadora Exemplo Ltda");
    fill("CNPJ", "11.222.333/0001-81");
    fill("E-mail", "contato@exemplo.com");
    fill("Senha", "SenhaForte123");
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    expect(await screen.findByText("CNPJ já cadastrado.")).toBeTruthy();
  });
});

describe("KYC copy", () => {
  it.each([
    "src/app/(dashboard)/configuracoes/verificacao/page.tsx",
    "src/components/auth/register-form.tsx",
    "src/components/auth/verify-email-view.tsx",
    "src/components/kyc/onboarding-documents.tsx",
    "src/components/kyc/status-meta.tsx",
    "src/app/(dashboard)/saque/page.tsx",
    "src/app/(dashboard)/configuracoes/page.tsx",
    "src/components/dashboard-fin/dashboard-financeiro.tsx",
    "src/lib/receive/purpose-copy.ts",
  ])("%s does not show the acronym to the client", (file) => {
    expect(readFileSync(resolve(process.cwd(), file), "utf8")).not.toMatch(/\(KYB\)|do KYB/);
  });
});
