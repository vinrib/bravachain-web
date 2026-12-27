// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import { ApiError } from "@/lib/client-api";
import { KYB_LINKS_STORAGE_KEY } from "@/lib/kyb-handoff";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
}));

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

// Dashboard/withdraw children with their own tests; only the notice matters here.
vi.mock("@/components/dashboard/welcome-hero-mobile", () => ({ WelcomeHeroMobile: () => null }));
vi.mock("@/components/dashboard/welcome-balance-card", () => ({ WelcomeBalanceCard: () => null }));
vi.mock("@/components/dashboard/my-accounts", () => ({ MyAccounts: () => null }));
vi.mock("@/components/dashboard/recent-payments", () => ({ RecentPayments: () => null }));
vi.mock("@/components/dashboard/em-processamento", () => ({ EmProcessamento: () => null }));
vi.mock("@/components/dashboard/saque-rapido", () => ({ SaqueRapido: () => null }));
vi.mock("@/components/dashboard/withdraw-history", () => ({ WithdrawHistory: () => null }));
vi.mock("@/lib/withdraw/use-preview", () => ({
  useWithdrawPreview: () => ({ data: null, loading: false, error: false }),
}));
vi.mock("@/components/toast-provider", () => ({
  useToast: () => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }),
}));

import VerificacaoPage from "@/app/(dashboard)/configuracoes/verificacao/page";
import DashboardPage from "@/app/(dashboard)/page";
import SaquePage from "@/app/(dashboard)/saque/page";

const RAW = "PrismaClientKnownRequestError userId=usr_123 AVENIA_API_KEY";
const DOC = {
  id: "d1",
  type: "CONTRATO_SOCIAL",
  fileName: "contrato.pdf",
  fileSizeKb: 10,
  uploadedAt: "2026-10-12T14:00:00Z",
};

const onboarding = (kybStatus: string, extra: Record<string, unknown> = {}) => ({
  kybStatus,
  kybSubmittedAt: null,
  kybApprovedAt: null,
  kybRejectedReason: null,
  documents: [],
  missingDocuments: ["CONTRATO_SOCIAL", "CARTAO_CNPJ"],
  ...extra,
});

const NOT_STARTED = onboarding("PENDING");
const DOCS_PENDING = onboarding("PENDING", {
  documents: [DOC],
  missingDocuments: ["CARTAO_CNPJ"],
});
const AWAITING = onboarding("PENDING", { documents: [DOC], missingDocuments: [] });
const SUBMITTED = onboarding("SUBMITTED", { documents: [DOC], missingDocuments: [] });
const REJECTED = onboarding("REJECTED", { kybRejectedReason: "Contrato social ilegível." });
const APPROVED = onboarding("APPROVED", { kybApprovedAt: "2026-12-02T01:30:00.000Z" });

const company = (localKycStatus = "APPROVED") => ({ localKycStatus, accountType: "COMPANY" });

function serve(kyc: unknown, companyStatus: unknown, submit: unknown = {}) {
  const reply = (value: unknown) =>
    value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
  apiFetchMock.mockImplementation((path: string) => {
    if (path === "/kyc/status") return reply(kyc);
    if (path === "/v1/onboarding/status") return reply(companyStatus);
    if (path === "/kyc/submit") return reply(submit);
    return reply({});
  });
}

const calls = (path: string) => apiFetchMock.mock.calls.filter(([p]) => p === path).length;
const show = (page: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      {page}
    </NextIntlClientProvider>,
  );
const bodyText = () => document.body.textContent ?? "";
const step = async (title: string) => {
  const heading = await screen.findByRole("heading", { level: 2, name: title });
  return within(heading.closest("section")!);
};

const BLOCKED = "Conta ainda não liberada para saque via Pix";
const RELEASED = "Conta liberada para saque via Pix";
const RULE =
  "Saques via Pix ficam disponíveis quando a Avenia aprovar as duas etapas: a identidade dos responsáveis e a verificação da empresa.";

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});
afterEach(cleanup);

describe("verification page: company, identity approved", () => {
  it.each([
    [
      "not started",
      NOT_STARTED,
      "Não iniciada",
      "Envie os dados e os documentos da empresa. A Avenia analisa e decide.",
      "A Avenia aprovou a identidade dos responsáveis. Falta a verificação da empresa.",
    ],
    [
      "documents pending",
      DOCS_PENDING,
      "Documentos pendentes",
      "Ainda faltam documentos da empresa. Envie para que a Avenia possa analisar.",
      "A Avenia aprovou a identidade dos responsáveis. Faltam documentos da empresa.",
    ],
    [
      "resubmit",
      onboarding("RESUBMIT", { documents: [DOC], missingDocuments: [] }),
      "Documentos pendentes",
      "Ainda faltam documentos da empresa. Envie para que a Avenia possa analisar.",
      "A Avenia aprovou a identidade dos responsáveis. Faltam documentos da empresa.",
    ],
    [
      "awaiting submission",
      AWAITING,
      "Aguardando envio",
      "Os documentos da empresa foram recebidos. Falta enviar a verificação.",
      "A Avenia aprovou a identidade dos responsáveis. Falta enviar a verificação da empresa.",
    ],
    [
      "submitted",
      SUBMITTED,
      "Em análise pela Avenia",
      "A Avenia está analisando os dados e os documentos da empresa. Não há nada a fazer agora.",
      "A Avenia aprovou a identidade dos responsáveis e está analisando a verificação da empresa.",
    ],
    [
      "under review",
      onboarding("UNDER_REVIEW"),
      "Em análise pela Avenia",
      "A Avenia está analisando os dados e os documentos da empresa. Não há nada a fazer agora.",
      "A Avenia aprovou a identidade dos responsáveis e está analisando a verificação da empresa.",
    ],
    [
      "rejected",
      REJECTED,
      "Recusada",
      "A Avenia recusou a verificação da empresa.",
      "A Avenia aprovou a identidade dos responsáveis e recusou a verificação da empresa.",
    ],
  ])("%s", async (_label, status, badge, body, subtitle) => {
    serve(company(), status);
    show(<VerificacaoPage />);

    expect(await screen.findByRole("heading", { level: 1, name: BLOCKED })).toBeTruthy();
    expect(screen.getByText(subtitle)).toBeTruthy();
    expect(screen.getByText(RULE)).toBeTruthy();
    const identity = await step("Identidade dos responsáveis");
    expect(identity.getByText("A Avenia aprovou a identidade dos responsáveis.")).toBeTruthy();
    const companyStep = await step("Verificação da empresa");
    const pill = companyStep.getByText(badge);
    expect(pill.querySelector("svg")).toBeTruthy();
    expect(companyStep.getByText(body)).toBeTruthy();
    expect(bodyText()).not.toContain(RELEASED);
    expect(calls("/v1/onboarding/status")).toBe(1);
  });

  it.each([
    ["not started", NOT_STARTED, "Iniciar verificação"],
    ["documents pending", DOCS_PENDING, "Enviar documentos"],
  ])("%s links to the company screen", async (_label, status, name) => {
    serve(company(), status);
    show(<VerificacaoPage />);

    const link = await screen.findByRole("link", { name });
    expect(link.getAttribute("href")).toBe("/empresa");
  });

  it.each([
    ["awaiting submission", AWAITING],
    ["rejected", REJECTED],
  ])("%s has no action", async (_label, status) => {
    serve(company(), status);
    show(<VerificacaoPage />);

    const companyStep = await step("Verificação da empresa");
    expect(companyStep.queryByRole("button")).toBeNull();
    expect(companyStep.queryByRole("link")).toBeNull();
  });

  it("in analysis: the button re-reads both signals", async () => {
    serve(company(), SUBMITTED);
    show(<VerificacaoPage />);
    const button = await screen.findByRole("button", { name: "Atualizar status" });

    serve(company(), APPROVED);
    fireEvent.click(button);

    expect(await screen.findByRole("heading", { level: 1, name: RELEASED })).toBeTruthy();
    expect(calls("/kyc/status")).toBe(2);
    expect(calls("/v1/onboarding/status")).toBe(2);
  });

  it.each([
    ["success", SUBMITTED, "Status atualizado."],
    ["failure", new ApiError(500, RAW), "Não foi possível atualizar o status."],
  ])("announces the refresh result only after the click: %s", async (_label, next, message) => {
    serve(company(), SUBMITTED);
    show(<VerificacaoPage />);
    const button = await screen.findByRole("button", { name: "Atualizar status" });
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.textContent).toBe("");

    let answer: () => void = () => {};
    const gate = new Promise<void>((done) => (answer = done));
    apiFetchMock.mockImplementation(async (path: string) => {
      await gate;
      if (path === "/kyc/status") return company();
      if (next instanceof Error) throw next;
      return next;
    });
    fireEvent.click(button);
    expect(region.textContent).toBe("");

    answer();
    await waitFor(() => expect(region.textContent).toBe(message));
    // Same node all along: a region mounted with its text is not announced.
    expect(screen.getByRole("status")).toBe(region);
  });

  it("shows the refusal reason exactly as Avenia sent it, and no block without it", async () => {
    serve(company(), REJECTED);
    const { unmount } = show(<VerificacaoPage />);
    expect(await screen.findByText("Motivo informado pela Avenia")).toBeTruthy();
    expect(screen.getByText("Contrato social ilegível.")).toBeTruthy();
    unmount();

    serve(company(), onboarding("REJECTED"));
    show(<VerificacaoPage />);
    expect(await screen.findByText("Recusada")).toBeTruthy();
    expect(screen.queryByText("Motivo informado pela Avenia")).toBeNull();
  });

  it("released: both approved, with the date in the São Paulo time zone", async () => {
    serve(company(), APPROVED);
    show(<VerificacaoPage />);

    expect(await screen.findByRole("heading", { level: 1, name: RELEASED })).toBeTruthy();
    expect(
      screen.getByText("A Avenia aprovou a identidade dos responsáveis e a verificação da empresa."),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "A Avenia aprovou as duas etapas. Saques via Pix estão disponíveis na sua conta.",
      ),
    ).toBeTruthy();
    expect(screen.getAllByText(/^Aprovada em/)).toHaveLength(1);
    expect(screen.getByText("Aprovada em 01/12/2026")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir para o início" }).getAttribute("href")).toBe("/");
    expect(bodyText()).not.toContain(RULE);
  });

  it.each([null, "not-a-date"])("shows no date line when the API sends %s", async (kybApprovedAt) => {
    serve(company(), onboarding("APPROVED", { kybApprovedAt }));
    show(<VerificacaoPage />);

    expect(await screen.findByRole("heading", { level: 1, name: RELEASED })).toBeTruthy();
    expect(bodyText()).not.toMatch(/Aprovada em|Invalid/);
  });

  it("explains how it works and keeps the standard footer", async () => {
    serve(company(), NOT_STARTED);
    show(<VerificacaoPage />);

    expect(await screen.findByRole("heading", { name: "Como funciona" })).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "A Avenia analisa a identidade dos responsáveis.",
      "A Avenia analisa a verificação da empresa.",
      "Saques via Pix ficam disponíveis quando as duas etapas estiverem aprovadas.",
    ]);
    expect(screen.getByText(pt.enviar.footer.executedByAvenia)).toBeTruthy();
  });
});

describe("verification page: company, identity not approved", () => {
  it.each([
    ["NOT_SUBMITTED", "Não iniciado", "Falta a verificação de identidade dos responsáveis."],
    [
      "PENDING",
      "Pendente",
      "A verificação de identidade dos responsáveis ainda não foi concluída.",
    ],
    [
      "PENDING_REVIEW",
      "Em análise",
      "A Avenia está analisando a verificação de identidade dos responsáveis.",
    ],
    [
      "REJECTED",
      "Rejeitado",
      "A Avenia recusou a verificação de identidade dos responsáveis.",
    ],
  ])("%s: identity badge, company badge and no action on step 2", async (status, badge, body) => {
    serve(company(status), DOCS_PENDING);
    show(<VerificacaoPage />);

    expect(await screen.findByRole("heading", { level: 1, name: BLOCKED })).toBeTruthy();
    const identity = await step("Identidade dos responsáveis");
    expect(identity.getByText(badge)).toBeTruthy();
    expect(identity.getByText(body)).toBeTruthy();
    const companyStep = await step("Verificação da empresa");
    expect(companyStep.getByText("Documentos pendentes")).toBeTruthy();
    expect(companyStep.queryByRole("button")).toBeNull();
    expect(companyStep.queryByRole("link")).toBeNull();
  });

  it("is not released when only the company is approved", async () => {
    serve(company("PENDING_REVIEW"), APPROVED);
    show(<VerificacaoPage />);

    expect(await screen.findByRole("heading", { level: 1, name: BLOCKED })).toBeTruthy();
    expect(bodyText()).not.toContain(RELEASED);
  });

  it("keeps the existing identity action", async () => {
    serve(company("NOT_SUBMITTED"), NOT_STARTED, {
      authorizedRepresentativeUrl: "https://example.test/rep",
    });
    show(<VerificacaoPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Iniciar verificação da conta" }));

    const link = await screen.findByRole("link", { name: "Abrir verificação" });
    expect(link.getAttribute("href")).toBe("https://example.test/rep");
  });

  it("keeps the links handed over by the signup", async () => {
    sessionStorage.setItem(
      KYB_LINKS_STORAGE_KEY,
      JSON.stringify({ authorizedRepresentativeUrl: "https://example.test/rep" }),
    );
    serve(company("NOT_SUBMITTED"), NOT_STARTED);
    show(<VerificacaoPage />);

    expect(await screen.findByRole("link", { name: "Abrir verificação" })).toBeTruthy();
  });
});

describe("company status that cannot be read", () => {
  it.each([
    ["read failure", new ApiError(500, RAW)],
    ["unknown status", onboarding(`${RAW} RELEASED`)],
    ["empty body", {}],
    ["null body", null],
    ["PENDING without the document lists", { kybStatus: "PENDING" }],
  ])("%s: generic error, nothing raw, never released", async (_label, status) => {
    serve(company(), status);
    show(<VerificacaoPage />);

    expect(
      await screen.findByText("Não foi possível carregar o status da verificação."),
    ).toBeTruthy();
    expect(bodyText()).not.toMatch(/Prisma|usr_123|AVENIA_API_KEY|liberada|Etapa/);

    serve(company(), SUBMITTED);
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Em análise pela Avenia")).toBeTruthy();
  });

  it("the notice also shows only the generic error", async () => {
    serve(company(), new ApiError(500, RAW));
    show(<DashboardPage />);

    expect(
      await screen.findByText("Não foi possível carregar o status da verificação."),
    ).toBeTruthy();
    expect(bodyText()).not.toMatch(/Prisma|usr_123|liberad|Empresa verificada/);
  });
});

describe("individual or unknown account type keeps the current screens", () => {
  const types: Array<[string, Record<string, unknown>]> = [
    ["INDIVIDUAL", { accountType: "INDIVIDUAL" }],
    ["null", { accountType: null }],
    ["absent", {}],
    ["unrecognized", { accountType: "SOMETHING" }],
  ];

  it.each(types)("%s: verification page", async (_label, type) => {
    serve({ localKycStatus: "PENDING", ...type }, NOT_STARTED);
    show(<VerificacaoPage />);

    expect(await screen.findByText("Verificação pendente")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Verificação" })).toBeTruthy();
    expect(await screen.findByText("Status da verificação")).toBeTruthy();
    expect(bodyText()).not.toMatch(/Etapa 1|liberada/);
    // Exactly what this page already did before: one read of each, by the current cards.
    expect(calls("/kyc/status")).toBe(1);
    expect(calls("/v1/onboarding/status")).toBe(1);
  });

  it.each(types)("%s: both reads start before either resolves", async (_label, type) => {
    let answer: () => void = () => {};
    const gate = new Promise<void>((done) => (answer = done));
    apiFetchMock.mockImplementation(async (path: string) => {
      await gate;
      return path === "/kyc/status" ? { localKycStatus: "PENDING", ...type } : NOT_STARTED;
    });
    show(<VerificacaoPage />);

    expect(calls("/kyc/status")).toBe(1);
    expect(calls("/v1/onboarding/status")).toBe(1);

    answer();
    expect(await screen.findByText("Status da verificação")).toBeTruthy();
    expect(screen.getByText("Verificação pendente")).toBeTruthy();
    expect(calls("/v1/onboarding/status")).toBe(1);
  });

  it("documents card: 403 keeps its text, other failures can be retried", async () => {
    const individual = { localKycStatus: "PENDING", accountType: "INDIVIDUAL" };
    serve(individual, new ApiError(403, RAW));
    const { unmount } = show(<VerificacaoPage />);
    expect(
      await screen.findByText("Conclua a verificação da empresa para ver o status dos documentos."),
    ).toBeTruthy();
    unmount();

    serve(individual, new ApiError(500, RAW));
    show(<VerificacaoPage />);
    const retry = await screen.findByRole("button", { name: "Tentar novamente" });
    serve(individual, NOT_STARTED);
    fireEvent.click(retry);
    expect(await screen.findByText("Status da verificação")).toBeTruthy();
    expect(bodyText()).not.toContain("Prisma");
  });

  it.each(types)("%s: dashboard keeps KycBanner and never reads the company", async (_l, type) => {
    serve({ localKycStatus: "PENDING", ...type }, NOT_STARTED);
    show(<DashboardPage />);

    expect(await screen.findByText("Verificação pendente")).toBeTruthy();
    expect(bodyText()).not.toContain("Saques via Pix");
    expect(calls("/v1/onboarding/status")).toBe(0);
  });

  it.each(types)("%s: approved dashboard and withdrawal have no notice", async (_l, type) => {
    serve({ localKycStatus: "APPROVED", ...type }, NOT_STARTED);
    const { unmount } = show(<DashboardPage />);
    expect(await screen.findByText("Identidade verificada")).toBeTruthy();
    expect(screen.queryByText("Empresa verificada")).toBeNull();
    unmount();

    show(<SaquePage />);
    await waitFor(() => expect(calls("/kyc/status")).toBe(2));
    expect(await screen.findByRole("button", { name: "Solicitar saque" })).toBeTruthy();
    expect(bodyText()).not.toContain("Saques via Pix");
    expect(calls("/v1/onboarding/status")).toBe(0);
  });
});

describe("dashboard badge", () => {
  const BADGE = /^(Empresa|Identidade) verificada$/;

  it("COMPANY with both steps approved: company badge only", async () => {
    serve(company(), APPROVED);
    show(<DashboardPage />);

    expect((await screen.findByText(BADGE)).textContent).toBe("Empresa verificada");
  });

  it("COMPANY with only the identity approved: no badge", async () => {
    serve(company(), NOT_STARTED);
    show(<DashboardPage />);

    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.queryByText(BADGE)).toBeNull();
  });

  it.each([
    ["INDIVIDUAL", "INDIVIDUAL"],
    ["unknown", null],
  ])("%s with the identity approved: identity badge only", async (_label, accountType) => {
    serve({ localKycStatus: "APPROVED", accountType }, APPROVED);
    show(<DashboardPage />);

    expect((await screen.findByText(BADGE)).textContent).toBe("Identidade verificada");
  });

  it.each([
    ["COMPANY", "COMPANY"],
    ["INDIVIDUAL", "INDIVIDUAL"],
    ["unknown", null],
  ])("%s with the identity not approved: no badge", async (_label, accountType) => {
    serve({ localKycStatus: "PENDING", accountType }, APPROVED);
    show(<DashboardPage />);

    // The verification prompt marks the point where the status was read.
    expect(
      await screen.findByText(
        accountType === "COMPANY" ? "Ir para a verificação" : "Verificação pendente",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(BADGE)).toBeNull();
  });
});

describe("notice", () => {
  const PREFIX = "Saques via Pix ainda não estão liberados.";
  const IDENTITY = "Falta a verificação de identidade dos responsáveis.";
  const COMPANY = "Falta a verificação da empresa.";
  const ANALYSIS = "A Avenia está analisando a verificação da empresa.";
  const REFUSED = "A Avenia recusou a verificação da empresa. Veja o motivo na verificação.";
  const BOTH = "Faltam a verificação de identidade dos responsáveis e a verificação da empresa.";

  it.each([
    ["identity not started", "NOT_SUBMITTED", APPROVED, IDENTITY, "action"],
    ["identity in analysis", "PENDING_REVIEW", APPROVED, IDENTITY, "analysis"],
    ["identity rejected", "REJECTED", APPROVED, IDENTITY, "rejected"],
    ["company not started", "APPROVED", NOT_STARTED, COMPANY, "action"],
    ["company documents pending", "APPROVED", DOCS_PENDING, COMPANY, "action"],
    ["company awaiting submission", "APPROVED", AWAITING, COMPANY, "action"],
    ["company in analysis", "APPROVED", SUBMITTED, ANALYSIS, "analysis"],
    ["company rejected", "APPROVED", REJECTED, REFUSED, "rejected"],
    ["both missing", "PENDING", NOT_STARTED, BOTH, "action"],
    ["both missing, company in analysis", "PENDING", SUBMITTED, BOTH, "action"],
  ])("dashboard: %s", async (_label, identity, status, text, tone) => {
    serve(company(identity), status);
    show(<DashboardPage />);

    const link = await screen.findByRole("link", { name: "Ir para a verificação" });
    expect(link.getAttribute("href")).toBe("/configuracoes/verificacao");
    expect(link.className).toContain("min-h-[44px]");
    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain(`${PREFIX} ${text}`);
    expect(notice.getAttribute("data-tone")).toBe(tone);
    // Replaces KycBanner and the "verified" pill instead of stacking with them.
    expect(screen.queryByText("Ver →")).toBeNull();
    expect(screen.queryByText("Empresa verificada")).toBeNull();
  });

  it("disappears when both steps are approved", async () => {
    serve(company(), APPROVED);
    show(<DashboardPage />);

    expect(await screen.findByText("Empresa verificada")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("withdrawal: same notice above the form", async () => {
    serve(company(), SUBMITTED);
    show(<SaquePage />);

    expect((await screen.findByRole("status")).textContent).toContain(`${PREFIX} ${ANALYSIS}`);
    expect(screen.getByRole("button", { name: "Solicitar saque" })).toBeTruthy();
  });

  it("withdrawal without identity: only the existing full-page warning", async () => {
    serve(company("PENDING"), NOT_STARTED);
    show(<SaquePage />);

    expect(await screen.findByText("Verificação necessária")).toBeTruthy();
    expect(bodyText()).not.toContain(PREFIX);
    expect(calls("/v1/onboarding/status")).toBe(0);
  });
});
