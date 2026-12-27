// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import { ApiError } from "@/lib/client-api";
import { completenessBody, dossierBody, missing } from "@/lib/onboarding/dossier.fixtures";
import type { AutosaveStatus } from "@/lib/onboarding/autosave";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const flags = vi.hoisted(() => ({ cadastroEmpresa: true }));
vi.mock("@/lib/feature-flags", () => ({ featureFlags: flags }));

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

// The frame alone: the state of the saving is simulated at the hook. The fields
// and the real saving are in registration-fields.test.tsx.
const autosave = vi.hoisted(() => ({
  status: null as string | null,
  flush: null as (() => Promise<boolean>) | null,
}));
vi.mock("@/lib/onboarding/autosave", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/onboarding/autosave")>();
  return {
    ...actual,
    useAutosave: (...args: Parameters<typeof actual.useAutosave>) => {
      const real = actual.useAutosave(...args);
      return {
        ...real,
        status: (autosave.status as AutosaveStatus | null) ?? real.status,
        flush: autosave.flush ?? real.flush,
      };
    },
  };
});

import EmpresaCadastroPage from "@/app/(dashboard)/configuracoes/verificacao/empresa/page";
import VerificacaoPage from "@/app/(dashboard)/configuracoes/verificacao/page";

const VERIFICATION = "/configuracoes/verificacao";
const URL = `${VERIFICATION}/empresa`;
const COMPANY = { localKycStatus: "APPROVED", accountType: "COMPANY" };
const status = (kybStatus: string) => ({
  kybStatus,
  kybSubmittedAt: null,
  kybApprovedAt: null,
  kybRejectedReason: null,
  documents: [],
  missingDocuments: ["CONTRATO_SOCIAL"],
});
const NAMED = dossierBody({ empresa: { razaoSocial: "Nova Importadora Ltda." } });
const STARTED = dossierBody({
  empresa: { razaoSocial: "Nova Importadora Ltda.", website: "nova.com.br" },
});
const RAW = "PrismaClientKnownRequestError userId=usr_123";
const FAIL = new ApiError(500, RAW);
const DISABLED = new ApiError(404, "Not Found", "feature_disabled");

let bodies: Record<string, unknown>;
const calls = (path: string) => apiFetchMock.mock.calls.filter(([p]) => p === path).length;
const DOSSIER = "/v1/onboarding/dossier";
const COMPLETENESS = "/v1/onboarding/dossier/completeness";

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="pt" messages={pt}>
    {node}
  </NextIntlClientProvider>
);
const page = async (etapa?: string | string[]) =>
  wrap(await EmpresaCadastroPage({ searchParams: Promise.resolve({ etapa }) }));
const show = async (etapa?: string | string[]) => render(await page(etapa));
const title = (name: string) => screen.findByRole("heading", { level: 1, name });
const steps = () => within(screen.getByRole("list", { name: "Etapas do cadastro" }));
const text = () => document.body.textContent ?? "";

beforeEach(() => {
  vi.clearAllMocks();
  flags.cadastroEmpresa = true;
  autosave.status = null;
  autosave.flush = null;
  localStorage.clear();
  sessionStorage.clear();
  bodies = {
    "/kyc/status": COMPANY,
    "/v1/onboarding/status": status("PENDING"),
    [DOSSIER]: NAMED,
    [COMPLETENESS]: completenessBody({ brl: [missing("empresa")] }),
  };
  apiFetchMock.mockImplementation((path: string) => {
    const body = bodies[path];
    return body instanceof Error ? Promise.reject(body) : Promise.resolve(body);
  });
});
afterEach(cleanup);

describe("who can open the registration", () => {
  it("does not exist with the flag off", async () => {
    flags.cadastroEmpresa = false;
    await expect(page("inicio")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it.each(["PENDING", "RESUBMIT"])("opens for a company in %s", async (kybStatus) => {
    bodies["/v1/onboarding/status"] = status(kybStatus);
    await show();
    await title("Antes de começar");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each(["SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED"])(
    "goes back to the verification in %s",
    async (kybStatus) => {
      bodies["/v1/onboarding/status"] = status(kybStatus);
      await show();
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith(VERIFICATION));
      expect(calls(DOSSIER)).toBe(0);
      expect(screen.queryByRole("heading", { name: "Antes de começar" })).toBeNull();
    },
  );

  it.each(["INDIVIDUAL", undefined])("goes back for an account of type %s", async (accountType) => {
    bodies["/kyc/status"] = { localKycStatus: "APPROVED", accountType };
    await show();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(VERIFICATION));
    expect(calls(DOSSIER)).toBe(0);
  });

  it("waits while the account is being read", async () => {
    apiFetchMock.mockReturnValue(new Promise(() => {}));
    await show();
    expect(screen.getByRole("status").textContent).toContain("Carregando");
    expect(router.replace).not.toHaveBeenCalled();
    expect(calls(DOSSIER)).toBe(0);
  });

  it.each([
    ["the account fails", "/kyc/status", FAIL],
    ["the company status fails", "/v1/onboarding/status", FAIL],
    ["the company status is unknown", "/v1/onboarding/status", status("OUTRO")],
    ["the dossier fails", DOSSIER, FAIL],
    ["the dossier is malformed", DOSSIER, {}],
  ])("shows an error and retries when %s", async (_name, path, body) => {
    const good = bodies[path];
    bodies[path] = body;
    await show();
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Antes de começar" })).toBeNull();
    expect(text()).not.toContain(RAW);
    bodies[path] = good;
    fireEvent.click(retry);
    await title("Antes de começar");
  });

  it.each([DOSSIER, COMPLETENESS])("says it is not available when %s is disabled", async (path) => {
    bodies[path] = DISABLED;
    await show();
    await screen.findByText("Este cadastro ainda não está disponível.");
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(text()).not.toMatch(/404|feature_disabled|Not Found/);
  });
});

describe("frame", () => {
  it("shows the company, the six steps, the current one and the legal text", async () => {
    bodies[COMPLETENESS] = completenessBody({
      brl: ["empresa", "declaracoes", "pessoas", "documentos"].map((etapa) => missing(etapa)),
    });
    await show("outra");
    await title("Antes de começar");
    expect(text()).toContain("Nova Importadora Ltda.");
    expect(steps().getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "1Início",
      "2Empresa",
      "3Atividade",
      "4Sócios",
      "5Documentos",
      "6Revisão",
    ]);
    expect(document.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain("Início");
    expect(text()).toContain("Etapa 1 de 6");
    expect(text()).toContain(
      "A Bravachain é uma plataforma de tecnologia da Wiress Tecnologia e Serviços LTDA. A custódia e a liquidação dos valores são feitas pela Avenia (BRLA Digital LTDA). A Bravachain não custodia valores.",
    );
  });

  it("does not say saved before anything was saved", async () => {
    await show();
    await title("Antes de começar");
    expect(text()).not.toContain("Salvo automaticamente");
  });

  it.each([
    ["saving", "Salvando…"],
    ["saved", "Salvo automaticamente"],
    ["error", "Não foi possível salvar."],
  ])("announces %s", async (state, message) => {
    autosave.status = state;
    await show();
    await title("Antes de começar");
    expect(screen.getByText(message).closest('[aria-live="polite"]')).not.toBeNull();
    expect(screen.queryAllByRole("button", { name: "Tentar de novo" })).toHaveLength(
      state === "error" ? 1 : 0,
    );
  });

  it("marks as done, and lets go back to, only what the completeness confirms", async () => {
    bodies[COMPLETENESS] = completenessBody({ usd: [missing("pessoas")] });
    await show("socios");
    await title("Sócios");
    expect(
      steps()
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label")),
    ).toEqual([
      "Voltar para Empresa, etapa preenchida",
      "Voltar para Atividade, etapa preenchida",
      "Voltar para Documentos, etapa preenchida",
    ]);
    fireEvent.click(steps().getByRole("button", { name: /Empresa/ }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`${URL}?etapa=empresa`));
  });

  it.each([
    ["fails", FAIL],
    ["is malformed", { rails: {} }],
  ])("marks nothing as done when the completeness %s", async (_name, body) => {
    bodies[DOSSIER] = STARTED;
    bodies[COMPLETENESS] = body;
    await show();
    await title("Antes de começar");
    expect(steps().queryAllByRole("button")).toEqual([]);
    expect(screen.queryByText("Continuar de onde parei")).toBeNull();
    expect(text()).toContain("Não foi possível carregar o andamento das etapas.");
    bodies[COMPLETENESS] = completenessBody();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await screen.findByText("4 de 4 etapas preenchidas");
  });

  it.each([
    ["socios", "Sócios"],
    ["documentos", "Documentos"],
    ["revisao", "Revisão"],
  ])("shows only the frame in %s", async (etapa, name) => {
    await show(etapa);
    await title(name);
    expect(text()).toContain("Esta etapa ainda não está disponível.");
    expect(document.querySelectorAll("input, select, textarea")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Continuar" })).toBeNull();
  });

  it.each([
    ["empresa", "Empresa"],
    ["atividade", "Atividade e declarações"],
  ])("shows the fields in %s", async (etapa, name) => {
    await show(etapa);
    await title(name);
    expect(text()).not.toContain("Esta etapa ainda não está disponível.");
    expect(document.querySelectorAll("input, select, textarea").length).toBeGreaterThan(0);
  });
});

describe("leaving a step", () => {
  it("waits for the pending save before changing the step", async () => {
    let finish: (ok: boolean) => void = () => {};
    autosave.flush = () => new Promise((resolve) => (finish = resolve));
    await show();
    fireEvent.click(await screen.findByRole("button", { name: "Começar" }));
    await Promise.resolve();
    expect(router.push).not.toHaveBeenCalled();
    finish(true);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`${URL}?etapa=empresa`));
  });

  it.each(["Voltar", "Salvar e continuar depois"])(
    "stays, with the error, when the save fails on %s",
    async (name) => {
      autosave.flush = vi.fn(() => Promise.resolve(false));
      autosave.status = "error";
      await show("empresa");
      const button = await screen.findByRole("button", { name });
      fireEvent.click(button);
      await waitFor(() => expect(autosave.flush).toHaveBeenCalled());
      await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
      expect(router.push).not.toHaveBeenCalled();
      expect(text()).toContain("Não foi possível salvar.");
    },
  );

  it("saves and goes back to the verification", async () => {
    await show("empresa");
    fireEvent.click(await screen.findByRole("button", { name: "Salvar e continuar depois" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(VERIFICATION));
  });

  it("reads the completeness again on a new step", async () => {
    const view = await show();
    await title("Antes de começar");
    expect(calls(COMPLETENESS)).toBe(1);
    view.rerender(await page("empresa"));
    await title("Empresa");
    await waitFor(() => expect(calls(COMPLETENESS)).toBe(2));
    expect(calls(DOSSIER)).toBe(1);
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("stores nothing in the browser", async () => {
    await show();
    fireEvent.click(await screen.findByRole("button", { name: "Começar" }));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(JSON.stringify(router.push.mock.calls)).not.toContain("Nova");
  });
});

describe("start step", () => {
  it("lists what to have at hand", async () => {
    await show();
    await title("Antes de começar");
    const items = (name: string) =>
      within(screen.getByRole("heading", { level: 2, name }).closest("section")!)
        .getAllByRole("listitem")
        .map((li) => li.textContent);
    expect(items("Tenha em mãos · empresa")).toEqual([
      "Dados da empresa (CNPJ, endereço, atividade)",
      "Contrato social consolidado, ou certidão da Junta Comercial com a alteração contratual",
      "Cartão CNPJ",
      "Comprovante de endereço da empresa (até 90 dias)",
      "Balanço, balancete ou DRE",
      "Organograma societário assinado por um diretor",
      "Comprovante de receita",
    ]);
    expect(items("De cada sócio ou administrador")).toEqual([
      "CNH ou passaporte (o RG não serve para pagamentos internacionais)",
      "Comprovante de endereço (até 90 dias)",
    ]);
    expect(text()).not.toContain("Extrato bancário");
  });

  it("offers no resume when nothing was saved", async () => {
    bodies[DOSSIER] = dossierBody();
    await show();
    await title("Antes de começar");
    expect(screen.queryByText("Continuar de onde parei")).toBeNull();
  });

  it("offers the resume with only the company name saved", async () => {
    await show();
    await screen.findByText("3 de 4 etapas preenchidas");
    fireEvent.click(screen.getByRole("button", { name: "Continuar de onde parei" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`${URL}?etapa=empresa`));
  });

  it("resumes at the review when the four steps are filled in", async () => {
    bodies[COMPLETENESS] = completenessBody();
    await show();
    await screen.findByText("4 de 4 etapas preenchidas");
    fireEvent.click(screen.getByRole("button", { name: "Continuar de onde parei" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`${URL}?etapa=revisao`));
  });

  it("resumes at the first incomplete step", async () => {
    bodies[DOSSIER] = STARTED;
    bodies[COMPLETENESS] = completenessBody({
      brl: [missing("pessoas")],
      eur: [missing("pre", "pre_requisito_nivel1")].map((m) => ({ ...m, etapa: "empresa" })),
      intl: [missing("documentos")],
    });
    await show();
    await screen.findByText("2 de 4 etapas preenchidas");
    expect(text()).not.toMatch(/Começar do zero|\d{2}\/\d{2}\/\d{4}/);
    fireEvent.click(screen.getByRole("button", { name: "Continuar de onde parei" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`${URL}?etapa=socios`));
  });
});

describe("entry in the verification page", () => {
  const entry = () => screen.queryByRole("link", { name: "Preencher cadastro da empresa" });
  const showVerification = async () => {
    const view = render(wrap(<VerificacaoPage />));
    await waitFor(() => expect(document.querySelector("h1")?.textContent).not.toBe("Verificação"));
    return view;
  };

  it.each([
    ["PENDING", true],
    ["RESUBMIT", true],
    ["SUBMITTED", false],
    ["UNDER_REVIEW", false],
    ["REJECTED", false],
    ["APPROVED", false],
  ])("for a company in %s: %s", async (kybStatus, visible) => {
    bodies["/v1/onboarding/status"] = status(kybStatus);
    await showVerification();
    expect(entry()?.getAttribute("href") ?? null).toBe(visible ? URL : null);
  });

  const DOC = { id: "d1", type: "X", fileName: "x.pdf", fileSizeKb: 1, uploadedAt: "2026-12-01" };
  const REGISTERING: Array<[string, Record<string, unknown>]> = [
    ["PENDING without documents", status("PENDING")],
    ["PENDING with documents missing", { ...status("PENDING"), documents: [DOC] }],
    ["RESUBMIT", status("RESUBMIT")],
  ];
  const oldLinks = () => document.querySelectorAll('a[href="/empresa"]').length;

  it.each(REGISTERING)("is the only button of the company step in %s", async (_name, body) => {
    bodies["/v1/onboarding/status"] = body;
    await showVerification();
    const section = entry()!.closest("section")!;
    expect(section.querySelectorAll("a, button")).toHaveLength(1);
    expect(oldLinks()).toBe(0);
  });

  it.each(REGISTERING)("leaves the old button in %s with the flag off", async (_name, body) => {
    flags.cadastroEmpresa = false;
    bodies["/v1/onboarding/status"] = body;
    await showVerification();
    expect(entry()).toBeNull();
    expect(oldLinks()).toBe(1);
  });

  it("is there before the identity is approved too", async () => {
    bodies["/kyc/status"] = { localKycStatus: "PENDING", accountType: "COMPANY" };
    await showVerification();
    expect(entry()).not.toBeNull();
  });

  it("is not there for an individual", async () => {
    bodies["/kyc/status"] = { localKycStatus: "APPROVED", accountType: "INDIVIDUAL" };
    render(wrap(<VerificacaoPage />));
    await screen.findByText("Verificação aprovada");
    expect(entry()).toBeNull();
  });

  it("leaves the page as it was with the flag off", async () => {
    flags.cadastroEmpresa = false;
    await showVerification();
    expect(entry()).toBeNull();
    const current = screen.getByRole("link", { name: "Iniciar verificação" });
    expect(current.getAttribute("href")).toBe("/empresa");
    expect(current.className).toContain("bg-[#011a0f]");
  });
});
