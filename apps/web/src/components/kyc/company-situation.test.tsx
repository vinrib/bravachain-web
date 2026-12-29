// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import en from "@/locales/en.json";
import es from "@/locales/es.json";
import { ApiError } from "@/lib/client-api";
import { KYB_LINKS_STORAGE_KEY } from "@/lib/kyb-handoff";
import { submissionBody } from "@/lib/onboarding/dossier.fixtures";
import { SITUATION_POLL_MS } from "@/lib/onboarding/use-submission";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams("token=t1"),
}));

const flags = vi.hoisted(() => ({ cadastroEmpresa: true }));
vi.mock("@/lib/feature-flags", () => ({ featureFlags: flags }));

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return {
    ...actual,
    apiFetch: (...args: unknown[]) => apiFetchMock(...args),
    verifyEmail: async () => ({ message: "E-mail confirmado." }),
  };
});

// Dashboard children with their own tests; only the notice matters here.
vi.mock("@/components/dashboard/welcome-hero-mobile", () => ({ WelcomeHeroMobile: () => null }));
vi.mock("@/components/dashboard/welcome-balance-card", () => ({ WelcomeBalanceCard: () => null }));
vi.mock("@/components/dashboard/my-accounts", () => ({ MyAccounts: () => null }));
vi.mock("@/components/dashboard/recent-payments", () => ({ RecentPayments: () => null }));
vi.mock("@/components/dashboard/em-processamento", () => ({ EmProcessamento: () => null }));
vi.mock("@/components/dashboard/saque-rapido", () => ({ SaqueRapido: () => null }));

import VerificacaoPage from "@/app/(dashboard)/configuracoes/verificacao/page";
import DashboardPage from "@/app/(dashboard)/page";
import { VerifyEmailView } from "@/components/auth/verify-email-view";

const SUBMISSION = "/v1/onboarding/dossier/submission";
const REGISTRATION = "/configuracoes/verificacao/empresa";
const HELP = "https://ajuda.invalid/";
const RAW = "PrismaClientKnownRequestError userId=usr_123";
const DISABLED = new ApiError(404, "Not Found", "feature_disabled");

const onboarding = (kybStatus: string, extra: object = {}) => ({
  kybStatus,
  kybSubmittedAt: null,
  kybApprovedAt: null,
  kybRejectedReason: null,
  documents: [],
  missingDocuments: ["CONTRATO_SOCIAL"],
  ...extra,
});

let bodies: Record<string, unknown>;
const calls = (path: string) => apiFetchMock.mock.calls.filter(([p]) => p === path).length;
const text = () => document.body.textContent ?? "";

const LOCALES = { pt, en, es };
const show = (node: React.ReactElement, locale: keyof typeof LOCALES = "pt") =>
  render(
    <NextIntlClientProvider locale={locale} messages={LOCALES[locale]}>
      {node}
    </NextIntlClientProvider>,
  );
const step = async (name: string) =>
  within((await screen.findByRole("heading", { level: 2, name })).closest("section")!);
const companyStep = () => step("Verificação da empresa");
const identityStep = () => step("Identidade dos responsáveis");
const actionsOf = (section: ReturnType<typeof within>) =>
  [...section.queryAllByRole("link"), ...section.queryAllByRole("button")].map(
    (item) => item.textContent,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_BRAVACHAIN_HELP_URL", HELP);
  sessionStorage.clear();
  flags.cadastroEmpresa = true;
  bodies = {
    "/kyc/status": { localKycStatus: "NOT_SUBMITTED", accountType: "COMPANY" },
    "/kyc/submit": { authorizedRepresentativeUrl: "https://example.test/rep" },
    "/v1/onboarding/status": onboarding("PENDING"),
    [SUBMISSION]: submissionBody(),
  };
  apiFetchMock.mockImplementation(async (path: string) => {
    const body = path in bodies ? bodies[path] : {};
    if (body instanceof Error) throw body;
    return body;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const ENTRY = "Preencher cadastro da empresa";
const OPEN = "Abrir cadastro da empresa";
const VIEW = "Ver situação";

describe("company card", () => {
  it.each([
    ["enviando", "Envio em andamento", [VIEW]],
    ["em_analise", "Em análise pela Avenia", [VIEW]],
    ["precisa_suporte", "Precisa de atendimento", ["Central de ajuda", VIEW]],
    ["precisa_corrigir", "Correção pedida", [OPEN]],
    ["recusado", "Recusada", [OPEN]],
    ["expirado", "Expirada", [OPEN]],
  ])("%s: badge, message of the API and its way to the registration", async (situacao, badge, actions) => {
    bodies[SUBMISSION] = submissionBody(situacao);
    show(<VerificacaoPage />);
    const card = await companyStep();
    expect(card.getByText(badge)).toBeTruthy();
    expect(card.getByText(`Mensagem da API: ${situacao}`)).toBeTruthy();
    expect(actionsOf(card)).toEqual(actions);
    expect(card.getByRole("link", { name: actions.at(-1) }).getAttribute("href")).toBe(REGISTRATION);
    // Nothing of the older signal, neither in the card nor on the top of the page.
    expect(text()).not.toMatch(/Não iniciada|Envie os dados|Falta a verificação da empresa|Faltam a/);
    expect(text()).not.toContain("Conta liberada");
  });

  it("leads to the help center when it needs support", async () => {
    bodies[SUBMISSION] = submissionBody("precisa_suporte");
    show(<VerificacaoPage />);
    const help = (await companyStep()).getByRole("link", { name: "Central de ajuda" });
    expect(help.getAttribute("href")).toBe(HELP);
  });

  it("nao_enviado: as before, with the button of the registration", async () => {
    show(<VerificacaoPage />);
    const card = await companyStep();
    expect(card.getByText("Não iniciada")).toBeTruthy();
    expect(actionsOf(card)).toEqual([ENTRY]);
    expect(text()).not.toContain("Mensagem da API");
  });

  it("aprovado: as before, out of the company status", async () => {
    bodies["/kyc/status"] = { localKycStatus: "APPROVED", accountType: "COMPANY" };
    bodies["/v1/onboarding/status"] = onboarding("APPROVED");
    bodies[SUBMISSION] = submissionBody("aprovado");
    show(<VerificacaoPage />);
    expect(await screen.findByText("Conta liberada para saque via Pix")).toBeTruthy();
    expect((await companyStep()).getByText("Aprovada")).toBeTruthy();
  });

  it.each(["PENDING", "SUBMITTED"])(
    "aprovado with the company still in %s: not released, and nothing to fill in",
    async (kybStatus) => {
      bodies["/kyc/status"] = { localKycStatus: "APPROVED", accountType: "COMPANY" };
      bodies["/v1/onboarding/status"] = onboarding(kybStatus);
      bodies[SUBMISSION] = submissionBody("aprovado");
      show(<VerificacaoPage />);
      const card = await companyStep();
      expect(card.queryByText("Aprovada")).toBeNull();
      expect(card.queryByRole("link", { name: ENTRY })).toBeNull();
      expect(document.querySelector('a[href="/empresa"]')).toBeNull();
      expect(card.getByRole("link", { name: VIEW })).toBeTruthy();
      expect(text()).not.toContain("Conta liberada");
    },
  );

  it("keeps an approved company approved, whatever an older submission says", async () => {
    bodies["/kyc/status"] = { localKycStatus: "APPROVED", accountType: "COMPANY" };
    bodies["/v1/onboarding/status"] = onboarding("APPROVED");
    bodies[SUBMISSION] = submissionBody("expirado");
    show(<VerificacaoPage />);
    expect(await screen.findByText("Conta liberada para saque via Pix")).toBeTruthy();
    expect(text()).not.toContain("Mensagem da API");
  });

  it("shows the reason of Avenia only while it is refused", async () => {
    const refused = onboarding("REJECTED", { kybRejectedReason: "Contrato ilegível." });
    bodies["/v1/onboarding/status"] = refused;
    bodies[SUBMISSION] = submissionBody("recusado");
    const { unmount } = show(<VerificacaoPage />);
    expect((await companyStep()).getByText("Contrato ilegível.")).toBeTruthy();
    unmount();
    bodies[SUBMISSION] = submissionBody("em_analise");
    show(<VerificacaoPage />);
    await companyStep();
    expect(text()).not.toContain("Contrato ilegível.");
  });

  it.each([
    ["em_analise", "A Avenia está analisando", "Cadastro em análise na Avenia"],
    ["recusado", "", "A Avenia não aprovou o cadastro da empresa"],
  ])("%s without a message: says it in its own words", async (situacao, _old, words) => {
    bodies[SUBMISSION] = submissionBody(situacao, { mensagem: null });
    show(<VerificacaoPage />);
    expect((await companyStep()).getByText(words)).toBeTruthy();
  });

  it.each([
    ["en", "Correction requested", "Open the company registration"],
    ["es", "Corrección solicitada", "Abrir el registro de la empresa"],
  ] as const)("speaks %s", async (locale, badge, action) => {
    bodies[SUBMISSION] = submissionBody("precisa_corrigir");
    show(<VerificacaoPage />, locale);
    expect(await screen.findByText(badge)).toBeTruthy();
    expect(screen.getByRole("link", { name: action })).toBeTruthy();
  });

  it("follows the situation while it is being sent", async () => {
    vi.useFakeTimers();
    bodies[SUBMISSION] = submissionBody("enviando");
    show(<VerificacaoPage />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(text()).toContain("Envio em andamento");
    bodies[SUBMISSION] = submissionBody("em_analise");
    await act(() => vi.advanceTimersByTimeAsync(SITUATION_POLL_MS));
    expect(text()).toContain("Mensagem da API: em_analise");
  });

  it("waits for the situation instead of offering to fill in what was sent", async () => {
    let answer: (value: unknown) => void = () => {};
    bodies[SUBMISSION] = new Promise((resolve) => (answer = resolve));
    show(<VerificacaoPage />);
    await waitFor(() => expect(calls(SUBMISSION)).toBe(1));
    expect(screen.queryByRole("link", { name: ENTRY })).toBeNull();
    answer(submissionBody("em_analise"));
    expect((await companyStep()).getByRole("link", { name: VIEW })).toBeTruthy();
  });
});

describe("situation that cannot be read", () => {
  it.each([
    ["500", new ApiError(500, RAW)],
    ["the network", new TypeError("Failed to fetch")],
    ["404 feature_disabled", DISABLED],
    ["a body out of the contract", { situacao: "aprovada!" }],
  ])("%s: the page and the notice go on as before", async (_name, body) => {
    bodies[SUBMISSION] = body;
    const { unmount } = show(<VerificacaoPage />);
    const card = await companyStep();
    expect(card.getByText("Não iniciada")).toBeTruthy();
    expect(actionsOf(card)).toEqual([ENTRY]);
    expect(text()).not.toMatch(/Prisma|Aprovada|Conta liberada/);
    expect(screen.queryByText("Não foi possível carregar o status da verificação.")).toBeNull();
    unmount();

    show(<DashboardPage />);
    expect((await screen.findByRole("status")).textContent).toContain(
      "Faltam a verificação de identidade dos responsáveis e a verificação da empresa.",
    );
  });
});

describe("notice of the first page", () => {
  it.each([
    ["enviando", "analysis"],
    ["em_analise", "analysis"],
    ["precisa_suporte", "action"],
    ["precisa_corrigir", "action"],
    ["recusado", "rejected"],
    ["expirado", "action"],
  ])("%s: the message of the API, in the tone %s", async (situacao, tone) => {
    bodies[SUBMISSION] = submissionBody(situacao);
    show(<DashboardPage />);
    const notice = await screen.findByRole("status");
    expect(notice.textContent).toContain(
      `Saques via Pix ainda não estão liberados. Mensagem da API: ${situacao}`,
    );
    expect(notice.getAttribute("data-tone")).toBe(tone);
    expect(text()).not.toMatch(/Faltam? a/);
    expect(
      within(notice).getByRole("link", { name: "Ir para a verificação" }).getAttribute("href"),
    ).toBe("/configuracoes/verificacao");
  });

  it("is not there with both steps approved", async () => {
    bodies["/kyc/status"] = { localKycStatus: "APPROVED", accountType: "COMPANY" };
    bodies["/v1/onboarding/status"] = onboarding("APPROVED");
    bodies[SUBMISSION] = submissionBody("aprovado");
    show(<DashboardPage />);
    expect(await screen.findByText("Empresa verificada")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("identity along with the registration", () => {
  const identityIs = (localKycStatus: string) => {
    bodies["/kyc/status"] = { localKycStatus, accountType: "COMPANY" };
  };

  it.each([
    ["em_analise", "NOT_SUBMITTED", "Em análise", "A Avenia está analisando a verificação", "analysis"],
    ["em_analise", "PENDING", "Em análise", "A Avenia está analisando a verificação", "analysis"],
    ["em_analise", "REJECTED", "Rejeitado", "A Avenia recusou a verificação", "analysis"],
    ["em_analise", "APPROVED", "Aprovado", "A Avenia aprovou a identidade", "analysis"],
    ["enviando", "NOT_SUBMITTED", "Pendente", "ainda não foi concluída", "analysis"],
    ["enviando", "PENDING_REVIEW", "Em análise", "A Avenia está analisando a verificação", "analysis"],
    ["precisa_corrigir", "NOT_SUBMITTED", "Não iniciado", "Falta a verificação", "action"],
    ["nao_enviado", "NOT_SUBMITTED", "Não iniciado", "Falta a verificação", "action"],
  ])("%s with %s: the card says %s and the notice agrees", async (situacao, status, badge, words, tone) => {
    identityIs(status);
    bodies[SUBMISSION] = submissionBody(situacao);
    const { unmount } = show(<VerificacaoPage />);
    const card = await identityStep();
    expect(card.getByText(badge)).toBeTruthy();
    expect(card.getByText(new RegExp(words))).toBeTruthy();
    expect(text()).not.toContain("Conta liberada");
    unmount();

    show(<DashboardPage />);
    const notice = await screen.findByRole("status");
    expect(notice.getAttribute("data-tone")).toBe(tone);
    if (situacao !== "nao_enviado") expect(notice.textContent).not.toMatch(/Faltam? a/);
  });

  it.each([
    ["em_analise", "analysis"],
    ["aprovado", "action"],
  ])("company approved, %s: the notice takes the status of the card", async (situacao, tone) => {
    identityIs("NOT_SUBMITTED");
    bodies["/v1/onboarding/status"] = onboarding("APPROVED");
    bodies[SUBMISSION] = submissionBody(situacao);
    const { unmount } = show(<VerificacaoPage />);
    const card = await identityStep();
    expect(card.getByText(tone === "analysis" ? "Em análise" : "Não iniciado")).toBeTruthy();
    expect(text()).not.toContain("Conta liberada");
    unmount();
    show(<DashboardPage />);
    expect((await screen.findByRole("status")).getAttribute("data-tone")).toBe(tone);
  });

  it("stays as it came with the flag off", async () => {
    flags.cadastroEmpresa = false;
    bodies[SUBMISSION] = submissionBody("em_analise");
    show(<VerificacaoPage />);
    expect((await identityStep()).getByText("Não iniciado")).toBeTruthy();
  });
});

describe("one language at a time", () => {
  const SENT = ["enviando", "em_analise", "precisa_suporte", "precisa_corrigir", "recusado", "expirado"] as const;
  const RETURNED = ["precisa_corrigir", "recusado", "expirado"] as const;
  const TALK = { pt: "Fale com a Central de ajuda.", en: "Talk to the Help Center.", es: "Habla con el Centro de ayuda." };
  const cardIn = (locale: keyof typeof LOCALES) =>
    step(LOCALES[locale].companyVerification.company.title);

  it.each(["en", "es"] as const)("%s: nothing of the API, but its own words", async (locale) => {
    for (const situacao of SENT) {
      bodies[SUBMISSION] = submissionBody(situacao);
      const title = LOCALES[locale].companyRegistration.situation.title[situacao];
      const page = show(<VerificacaoPage />, locale);
      const heading = LOCALES[locale].companyVerification.company.title;
      const card = (await screen.findByRole("heading", { level: 2, name: heading })).closest("section");
      // Once, not twice; the badge may have the same words.
      const lines = [...card!.querySelectorAll("p")].map((line) => line.textContent ?? "");
      expect(lines.filter((line) => line.includes(title))).toHaveLength(1);
      expect(text()).not.toContain("Mensagem da API");
      page.unmount();
      const home = show(<DashboardPage />, locale);
      const notice = await screen.findByRole("status");
      expect(notice.textContent).toContain(title);
      expect(notice.textContent).not.toContain("Mensagem da API");
      home.unmount();
    }
  });

  it.each(["en", "es"] as const)("%s: leads to the help center when it cannot be sent again", async (locale) => {
    for (const situacao of RETURNED) {
      for (const podeReenviar of [false, true]) {
        bodies[SUBMISSION] = submissionBody(situacao, { podeReenviar });
        const page = show(<VerificacaoPage />, locale);
        const link = (await cardIn(locale)).queryByRole("link", {
          name: LOCALES[locale].companyRegistration.help.link,
        });
        expect(link?.getAttribute("href")).toBe(podeReenviar ? undefined : HELP);
        page.unmount();
        const home = show(<DashboardPage />, locale);
        const notice = await screen.findByRole("status");
        expect(notice.textContent?.includes(TALK[locale])).toBe(!podeReenviar);
        home.unmount();
      }
    }
  });

  it("pt: the message of the API already says it", async () => {
    bodies[SUBMISSION] = submissionBody("recusado");
    const page = show(<VerificacaoPage />);
    expect((await companyStep()).getByText("Mensagem da API: recusado")).toBeTruthy();
    expect(text()).not.toContain(TALK.pt);
    page.unmount();
    show(<DashboardPage />);
    const notice = await screen.findByRole("status");
    expect(notice.textContent).toContain("Mensagem da API: recusado");
    expect(notice.textContent).not.toContain(TALK.pt);
  });

  it.each([
    ["pt", ["Não iniciado", "Pendente", "Em análise", "Rejeitado", "Aprovado"]],
    ["en", ["Not started", "Pending", "Under review", "Declined", "Approved"]],
    ["es", ["No iniciado", "Pendiente", "En análisis", "Rechazado", "Aprobado"]],
  ] as const)("%s: the badge of the identity", async (locale, badges) => {
    const statuses = ["NOT_SUBMITTED", "PENDING", "PENDING_REVIEW", "REJECTED", "APPROVED"];
    for (const [index, localKycStatus] of statuses.entries()) {
      bodies["/kyc/status"] = { localKycStatus, accountType: "COMPANY" };
      const page = show(<VerificacaoPage />, locale);
      const card = await step(LOCALES[locale].companyVerification.identity.title);
      expect(card.getByText(badges[index]!)).toBeTruthy();
      page.unmount();
    }
  });
});

describe("identity of a company", () => {
  it.each(["NOT_SUBMITTED", "REJECTED", "PENDING", "PENDING_REVIEW", "APPROVED"])(
    "%s: offers no other way to start it",
    async (localKycStatus) => {
      bodies["/kyc/status"] = { localKycStatus, accountType: "COMPANY" };
      show(<VerificacaoPage />);
      expect(actionsOf(await identityStep())).toEqual([]);
      expect(calls("/kyc/submit")).toBe(0);
    },
  );

  it("keeps the links that Avenia already gave", async () => {
    sessionStorage.setItem(
      KYB_LINKS_STORAGE_KEY,
      JSON.stringify({
        basicCompanyDataUrl: "https://example.test/data",
        authorizedRepresentativeUrl: "https://example.test/rep",
      }),
    );
    show(<VerificacaoPage />);
    await screen.findAllByRole("link", { name: "Abrir verificação" });
    const links = (await identityStep()).getAllByRole("link", { name: "Abrir verificação" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://example.test/data",
      "https://example.test/rep",
    ]);
  });

  it.each([null, undefined])("is not started for an account of type %s either", async (accountType) => {
    bodies["/kyc/status"] = { localKycStatus: "NOT_SUBMITTED", accountType };
    show(<VerificacaoPage />);
    expect(await screen.findByText("Verificação necessária")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Iniciar verificação da conta" })).toBeNull();
  });
});

describe("after confirming the e-mail", () => {
  const start = async () =>
    fireEvent.click(await screen.findByRole("button", { name: "Iniciar verificação da conta" }));

  it.each(["COMPANY", null])("takes an account of type %s to the page, starting nothing", async (accountType) => {
    bodies["/kyc/status"] = { localKycStatus: "NOT_SUBMITTED", accountType };
    show(<VerifyEmailView />);
    await start();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/configuracoes/verificacao"));
    expect(calls("/kyc/submit")).toBe(0);
  });

  it("starts nothing when the account cannot be read", async () => {
    bodies["/kyc/status"] = new ApiError(500, RAW);
    show(<VerifyEmailView />);
    await start();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível iniciar a verificação da conta.",
    );
    expect(calls("/kyc/submit")).toBe(0);
  });

  it("asks to sign in without a session", async () => {
    bodies["/kyc/status"] = new ApiError(401, RAW);
    show(<VerifyEmailView />);
    await start();
    expect(await screen.findByRole("link", { name: "Entrar para iniciar verificação" })).toBeTruthy();
  });

  it("goes on starting it for an individual", async () => {
    bodies["/kyc/status"] = { localKycStatus: "NOT_SUBMITTED", accountType: "INDIVIDUAL" };
    show(<VerifyEmailView />);
    await start();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/configuracoes/verificacao"));
    expect(calls("/kyc/submit")).toBe(1);
  });

  it("does as before with the flag off", async () => {
    flags.cadastroEmpresa = false;
    show(<VerifyEmailView />);
    await start();
    await waitFor(() => expect(calls("/kyc/submit")).toBe(1));
    expect(calls("/kyc/status")).toBe(0);
  });
});

describe("what does not change", () => {
  it("asks nothing of the submission, and shows the same, with the flag off", async () => {
    flags.cadastroEmpresa = false;
    bodies[SUBMISSION] = submissionBody("em_analise");
    const { unmount } = show(<VerificacaoPage />);
    expect(actionsOf(await identityStep())).toEqual(["Iniciar verificação da conta"]);
    const card = await companyStep();
    expect(card.getByText("Não iniciada")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Iniciar verificação da conta" }));
    expect(await screen.findByRole("link", { name: "Abrir verificação" })).toBeTruthy();
    expect(calls("/kyc/submit")).toBe(1);
    unmount();
    show(<DashboardPage />);
    expect((await screen.findByRole("status")).textContent).toContain("Faltam a verificação");
    expect(calls(SUBMISSION)).toBe(0);
  });

  it("is the same page for an individual, with the flag on or off", async () => {
    bodies["/kyc/status"] = { localKycStatus: "NOT_SUBMITTED", accountType: "INDIVIDUAL" };
    const pages: string[] = [];
    for (const on of [false, true]) {
      flags.cadastroEmpresa = on;
      for (const Page of [VerificacaoPage, DashboardPage]) {
        const { container, unmount } = show(<Page />);
        await screen.findByText("Verificação necessária");
        if (Page === VerificacaoPage) await screen.findByText("Status da verificação");
        pages.push(container.innerHTML);
        unmount();
      }
    }
    expect(pages.slice(2)).toEqual(pages.slice(0, 2));
    expect(pages[0]).toContain("Iniciar verificação da conta");
    expect(calls(SUBMISSION)).toBe(0);
  });
});
