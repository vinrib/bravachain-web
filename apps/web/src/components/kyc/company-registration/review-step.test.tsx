// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import en from "@/locales/en.json";
import es from "@/locales/es.json";
import { ApiError } from "@/lib/client-api";
import {
  completenessBody,
  documentBody,
  dossierBody,
  missing,
  personBody,
  submissionBody,
  termsBody,
} from "@/lib/onboarding/dossier.fixtures";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

import { CompanyRegistration } from "./company-registration";
import type { RegistrationStep } from "@/lib/onboarding/registration-steps";

type Body = Record<string, unknown>;

const VERIFICATION = "/configuracoes/verificacao";
const DOSSIER = "/v1/onboarding/dossier";
const ACCOUNT = `POST ${DOSSIER}/account`;
const TERMS = `GET ${DOSSIER}/terms`;
const ACCEPT = `POST ${DOSSIER}/terms/accept`;
const SITUATION = `GET ${DOSSIER}/submission`;
const SUBMIT = `POST ${DOSSIER}/submission`;
const RESEND = `POST ${DOSSIER}/submission/resend`;
const COMPLETENESS = `GET ${DOSSIER}/completeness`;
const HELP = "https://ajuda.invalid/";
const RAW = "PrismaClientKnownRequestError SEGREDO";
const LOST = new TypeError("Failed to fetch");
const conflict = (code: string, body?: Body) => new ApiError(409, RAW, code, body);
const unavailable = (code: string) => new ApiError(503, RAW, code);

let stored: Body;
let kybStatus: string;
let completeness: unknown;
let situation: unknown;
let terms: unknown;
/** Answers in place of the usual ones: an error, a body or a function. */
let answers: Record<string, unknown>;
let calls: Array<{ key: string; body: unknown }>;

const count = (key: string) => calls.filter((call) => call.key === key).length;
const bodyOf = (key: string) => calls.find((call) => call.key === key)?.body;
/** Everything that changes something, in order. */
const writes = () => calls.map(({ key }) => key).filter((key) => !key.startsWith("GET"));

const READY = dossierBody({
  empresa: {
    razaoSocial: "Nova Importadora Ltda.",
    cnpj: "12345678000195",
    dataConstituicao: "2019-03-08T00:00:00.000Z",
    naturezaJuridica: "Sociedade Limitada",
    naicsCode: "423990",
    endereco: { street: "Rua A, 10", city: "Rio Branco", state: "AC", postalCode: "69900000", country: "BR" },
  },
  declaracoes: { accountPurposes: ["payroll"], mainClientCountries: ["US"] },
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_BRAVACHAIN_TERMS_URL", "https://brava.invalid/termos");
  vi.stubEnv("NEXT_PUBLIC_BRAVACHAIN_PRIVACY_URL", "https://brava.invalid/privacidade");
  vi.stubEnv("NEXT_PUBLIC_BRAVACHAIN_TERMS_VERSION", "2026-12");
  vi.stubEnv("NEXT_PUBLIC_BRAVACHAIN_HELP_URL", HELP);
  stored = {
    ...READY,
    pessoas: [
      personBody({ cpf: "12345678909", roles: ["SOCIO"], ownershipPercent: "60", fullName: "Ana Ribeiro" }),
    ],
    documentosEmpresa: [documentBody("CARTAO_CNPJ", { personId: null })],
  };
  kybStatus = "PENDING";
  completeness = completenessBody();
  situation = submissionBody();
  terms = termsBody();
  answers = {};
  calls = [];
  apiFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url.split("?")[0]}`;
    calls.push({ key, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    const given = answers[key];
    if (given !== undefined) {
      const answer = typeof given === "function" ? await (given as () => unknown)() : given;
      if (answer instanceof Error) throw answer;
      return answer;
    }
    if (url === "/kyc/status") return { localKycStatus: "APPROVED", accountType: "COMPANY" };
    if (url === "/v1/onboarding/status") {
      return {
        kybStatus,
        kybSubmittedAt: null,
        kybApprovedAt: null,
        kybRejectedReason: null,
        documents: [],
        missingDocuments: [],
      };
    }
    if (key === COMPLETENESS) return structuredClone(completeness);
    if (key === SITUATION) return structuredClone(situation);
    if (key === TERMS) return structuredClone(terms);
    if (key === ACCOUNT) return { pronto: true };
    if (key === ACCEPT) {
      terms = termsBody({ aceito: true, aceitoEm: "2026-12-21T12:00:00.000Z" });
      return {};
    }
    if (key === SUBMIT || key === RESEND) return (situation = submissionBody("enviando"));
    return { ...structuredClone(stored), lockedFields: [] };
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const settle = (ms = 1000) => act(() => vi.advanceTimersByTimeAsync(ms));
const text = () => document.body.textContent ?? "";
const LOCALES = { pt, en, es };
const page = (step: RegistrationStep, locale: keyof typeof LOCALES = "pt") => (
  <NextIntlClientProvider locale={locale} messages={LOCALES[locale]}>
    <CompanyRegistration step={step} />
  </NextIntlClientProvider>
);
async function show(step: RegistrationStep = "revisao", locale: keyof typeof LOCALES = "pt") {
  const view = render(page(step, locale));
  await settle();
  return {
    ...view,
    go: async (next: RegistrationStep) => {
      view.rerender(page(next, locale));
      await settle();
    },
  };
}

const DECLARATION = "Declaro que as informações e os documentos enviados são verdadeiros.";
const PLATFORM = "Aceito os Termos de Uso e a Política de Privacidade, em nome da empresa.";
const AVENIA = "Aceito os termos da Avenia, em nome da empresa.";
const SEND = "Enviar para análise da Avenia";
const AGAIN = "Enviar de novo";
const PREPARE = "Preparar o aceite";

const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.getByRole("link", { name }) as HTMLAnchorElement;
const click = async (name: string) => {
  fireEvent.click(button(name));
  await settle();
};
const tick = (...names: string[]) => names.forEach((name) => fireEvent.click(box(name)));
const tickAll = () => tick(DECLARATION, PLATFORM, AVENIA);
const alertText = () => screen.getByRole("alert").textContent;
/** Fills in the boxes and sends. */
async function send(name = SEND) {
  tickAll();
  await click(name);
}

describe("summary", () => {
  it("shows the four blocks, with the CPF masked", async () => {
    await show();
    const block = (name: string) => screen.getByRole("region", { name }).textContent;
    expect(block("Empresa")).toContain("Nova Importadora Ltda.");
    expect(block("Empresa")).toContain("12.345.678/0001-95");
    expect(block("Empresa")).toContain("08/03/2019");
    expect(block("Atividade")).toContain("Folha de pagamento");
    expect(block("Sócios")).toContain("Ana Ribeiro");
    expect(block("Sócios")).toContain("***.456.789-**");
    expect(block("Documentos")).toContain("Cartão CNPJ");
    expect(document.body.innerHTML).not.toMatch(/123\.456\.789-09|12345678909/);
  });

  it("never shows a CPF that it cannot mask", async () => {
    stored.pessoas = [personBody({ cpf: "987654" })];
    await show();
    expect(text()).not.toContain("987654");
  });

  it.each([
    ["Empresa", "empresa"],
    ["Atividade", "atividade"],
    ["Sócios", "socios"],
    ["Documentos", "documentos"],
  ])("edits %s in its step", async (name, step) => {
    await show();
    await click(`Editar ${name}`);
    expect(router.push).toHaveBeenCalledWith(`${VERIFICATION}/empresa?etapa=${step}`);
  });
});

describe("before sending", () => {
  it("is ready for every currency when the API misses nothing", async () => {
    await show();
    expect(text()).toContain("Pronto para todas as moedas");
    expect(text()).toContain("Reais, Dólar, Euro e Pagamentos internacionais");
  });

  it("lists what is missing, the currencies that need it, and leads to its step", async () => {
    const cpf = { ...missing("pessoas", "cpf", "p1"), rotulo: "CPF" };
    const receipt = { ...missing("documentos", "doc"), rotulo: "Comprovante de receita" };
    completeness = completenessBody({ usd: [receipt, cpf], eur: [receipt] });
    await show();
    expect(text()).toContain("Falta para enviar");
    expect(text()).toContain(
      "O envio só fica ativo com tudo completo para todas as etapas.",
    );
    const items = within(screen.getByRole("list", { name: "Falta para enviar" })).getAllByRole("button");
    expect(items.map((item) => item.textContent)).toEqual([
      "Comprovante de receitaNecessário para: Dólar, Euro",
      "Ana Ribeiro: CPFNecessário para: Dólar",
    ]);
    expect(button(SEND).disabled).toBe(true);
    expect(text()).toContain("Complete o que falta para enviar");
    fireEvent.click(items[1]!);
    await settle();
    expect(router.push).toHaveBeenLastCalledWith(`${VERIFICATION}/empresa?etapa=socios`);
    fireEvent.click(items[0]!);
    await settle();
    expect(router.push).toHaveBeenLastCalledWith(`${VERIFICATION}/empresa?etapa=documentos`);
  });

  it("asks nothing about the terms of Avenia while something is missing", async () => {
    completeness = completenessBody({ brl: [missing("empresa")] });
    await show();
    expect(count(TERMS)).toBe(0);
    expect(screen.queryByRole("button", { name: PREPARE })).toBeNull();
  });

  it("reads the completeness again after what was saved, on entering", async () => {
    const view = await show("empresa");
    completeness = completenessBody({ brl: [missing("empresa")] });
    fireEvent.change(screen.getByLabelText(/Cidade/), { target: { value: "Xapuri" } });
    await view.go("revisao");
    expect(calls.map(({ key }) => key).lastIndexOf(COMPLETENESS)).toBeGreaterThan(
      calls.map(({ key }) => key).lastIndexOf(`PUT ${DOSSIER}/company`),
    );
    expect(text()).toContain("Falta para enviar");
  });

  it("does not say it is ready when the completeness cannot be read", async () => {
    answers[COMPLETENESS] = new ApiError(500, RAW);
    await show();
    expect(text()).not.toContain("Pronto para todas as moedas");
    expect(button(SEND).disabled).toBe(true);
    delete answers[COMPLETENESS];
    await click("Tentar de novo");
    expect(text()).toContain("Pronto para todas as moedas");
  });
});

describe("boxes", () => {
  it("come not ticked, also after leaving and coming back, and hold the button", async () => {
    const view = await show();
    const boxes = [DECLARATION, PLATFORM, AVENIA];
    expect(boxes.map((name) => box(name).checked)).toEqual([false, false, false]);
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    for (const name of boxes) {
      expect(button(SEND).disabled).toBe(true);
      expect(document.getElementById("cadastro-blocked")?.textContent).toBeTruthy();
      tick(name);
    }
    expect(button(SEND).disabled).toBe(false);
    expect(document.getElementById("cadastro-blocked")).toBeNull();
    await view.go("empresa");
    await view.go("revisao");
    expect(boxes.map((name) => box(name).checked)).toEqual([false, false, false]);
  });

  it("shows every link, in order, in a new tab", async () => {
    await show();
    expect(text()).toContain("Versão 2026-12");
    expect(link("Termos de Uso").href).toBe("https://brava.invalid/termos");
    expect(link("Política de Privacidade").href).toBe("https://brava.invalid/privacidade");
    const avenia = screen
      .getAllByRole("link")
      .filter((item) => (item as HTMLAnchorElement).href.includes("avenia.invalid"));
    expect(avenia.map((item) => item.textContent)).toEqual(["Termos de uso", "Privacidade"]);
    for (const item of [link("Termos de Uso"), link("Política de Privacidade"), ...avenia]) {
      expect(item.getAttribute("target")).toBe("_blank");
      expect(item.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it.each([
    ["NEXT_PUBLIC_BRAVACHAIN_TERMS_URL", ""],
    ["NEXT_PUBLIC_BRAVACHAIN_PRIVACY_URL", ""],
    ["NEXT_PUBLIC_BRAVACHAIN_TERMS_VERSION", ""],
    ["NEXT_PUBLIC_BRAVACHAIN_TERMS_VERSION", "versão 1"],
    ["NEXT_PUBLIC_BRAVACHAIN_TERMS_URL", "http://brava.invalid/termos"],
  ])("cannot send with %s as '%s', and says so", async (name, value) => {
    vi.stubEnv(name, value);
    await show();
    expect(screen.queryByRole("checkbox", { name: PLATFORM })).toBeNull();
    tick(DECLARATION, AVENIA);
    expect(button(SEND).disabled).toBe(true);
    expect(text()).toContain("O envio está indisponível");
  });

  it("shows when the terms of Avenia were accepted, in São Paulo, instead of the box", async () => {
    terms = termsBody({ aceito: true, aceitoEm: "2026-12-20T01:30:00.000Z" });
    await show();
    expect(screen.queryByRole("checkbox", { name: AVENIA })).toBeNull();
    expect(text()).toContain("Aceito em 19/12/2026");
    tick(DECLARATION, PLATFORM);
    await click(SEND);
    expect(writes()).toEqual([SUBMIT]);
  });

  it.each([
    ["pt", "Aceito", null],
    ["pt", "Aceito", "ontem"],
    ["en", "Accepted", null],
    ["es", "Aceptado", null],
  ] as const)("shows them accepted without a date (%s: %s, %j)", async (locale, label, aceitoEm) => {
    terms = termsBody({ aceito: true, aceitoEm });
    await show("revisao", locale);
    expect(screen.getByText(label, { exact: true })).toBeTruthy();
    // Only the two of Bravachain are left.
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  });

  it("sends with terms accepted without a date", async () => {
    terms = termsBody({ aceito: true, aceitoEm: null });
    await show();
    tick(DECLARATION, PLATFORM);
    await click(SEND);
    expect(writes()).toEqual([SUBMIT]);
  });

  it("does not ask for terms that are not needed", async () => {
    terms = termsBody({ obrigatorio: false, documentos: [] });
    await show();
    expect(screen.queryByRole("checkbox", { name: AVENIA })).toBeNull();
    tick(DECLARATION, PLATFORM);
    await click(SEND);
    expect(writes()).toEqual([SUBMIT]);
  });
});

describe("account at Avenia", () => {
  beforeEach(() => {
    answers[TERMS] = () => (count(ACCOUNT) > 0 ? termsBody() : conflict("account_not_ready"));
  });

  it("is only created on a click, once, and then the terms are read", async () => {
    await show();
    await settle(60_000);
    expect(count(ACCOUNT)).toBe(0);
    expect(button(SEND).disabled).toBe(true);
    const target = button(PREPARE);
    fireEvent.click(target);
    fireEvent.click(target);
    await settle();
    expect(count(ACCOUNT)).toBe(1);
    expect(box(AVENIA).checked).toBe(false);
    expect(screen.queryByRole("button", { name: PREPARE })).toBeNull();
    expect(writes()).toEqual([ACCOUNT]);
  });

  it("sends to the help center, with no other try, when it needs support", async () => {
    answers[ACCOUNT] = conflict("account_needs_support");
    const view = await show();
    await click(PREPARE);
    expect(link("Central de ajuda").href).toBe(HELP);
    expect(screen.queryByRole("button", { name: PREPARE })).toBeNull();
    await view.go("empresa");
    await view.go("revisao");
    expect(screen.queryByRole("button", { name: PREPARE })).toBeNull();
    expect(text()).not.toContain(RAW);
  });

  it("goes to the confirmation of the e-mail", async () => {
    answers[ACCOUNT] = new ApiError(403, RAW, "EMAIL_NOT_VERIFIED");
    await show();
    await click(PREPARE);
    expect(router.replace).toHaveBeenCalledWith("/confirmar-email?reason=email_not_verified");
  });

  it("shows what is missing when the API says it is incomplete", async () => {
    answers[ACCOUNT] = conflict("dossier_incomplete", {
      faltando: [{ chave: "cnpj", rotulo: "CNPJ da empresa", etapa: "empresa" }],
    });
    await show();
    const before = count(COMPLETENESS);
    await click(PREPARE);
    expect(button("CNPJ da empresa")).toBeTruthy();
    expect(count(COMPLETENESS)).toBeGreaterThan(before);
  });

  it.each([
    ["503", unavailable("account_unavailable")],
    ["a lost answer", LOST],
    ["a malformed answer", { pronto: "sim" }],
  ])("reads the terms again, and does not repeat by itself, after %s", async (_name, answer) => {
    answers[TERMS] = conflict("account_not_ready");
    answers[ACCOUNT] = answer;
    await show();
    await click(PREPARE);
    await settle(60_000);
    expect(count(ACCOUNT)).toBe(1);
    expect(count(TERMS)).toBe(2);
    expect(alertText()).toContain("Não foi possível preparar o aceite");
    expect(button(PREPARE).disabled).toBe(false);
  });
});

describe("reading the terms of Avenia", () => {
  it.each([
    ["503", unavailable("terms_unavailable")],
    ["a malformed body", { obrigatorio: true }],
  ])("lets try again after %s", async (_name, answer) => {
    answers[TERMS] = answer;
    await show();
    expect(text()).toContain("Não foi possível carregar os termos da Avenia.");
    expect(screen.queryByRole("button", { name: PREPARE })).toBeNull();
    expect(button(SEND).disabled).toBe(true);
    delete answers[TERMS];
    await click("Tentar de novo");
    expect(box(AVENIA).checked).toBe(false);
  });
});

describe("sending", () => {
  it("accepts the terms, sends, and shows where it stands", async () => {
    await show();
    await send();
    expect(writes()).toEqual([ACCEPT, SUBMIT]);
    expect(bodyOf(ACCEPT)).toEqual({ versao: 1, aceito: true });
    expect(bodyOf(SUBMIT)).toEqual({ declaracao: true, termosVersao: "2026-12" });
    expect(text()).toContain("Mensagem da API: enviando");
    expect(screen.queryByRole("button", { name: SEND })).toBeNull();
    expect(calls.some(({ key }) => key.includes("/kyc/submit"))).toBe(false);
  });

  it("does it once on a double click", async () => {
    await show();
    tickAll();
    const target = button(SEND);
    fireEvent.click(target);
    fireEvent.click(target);
    await settle();
    expect(writes()).toEqual([ACCEPT, SUBMIT]);
  });

  it("saves what is still being typed before, and stops when it cannot", async () => {
    const view = await show("empresa");
    fireEvent.change(screen.getByLabelText(/Cidade/), { target: { value: "Xapuri" } });
    answers[`PUT ${DOSSIER}/company`] = new ApiError(500, RAW);
    await view.go("revisao");
    tickAll();
    await click(SEND);
    expect(count(ACCEPT) + count(SUBMIT)).toBe(0);
    expect(alertText()).toContain("não foi salv");
    delete answers[`PUT ${DOSSIER}/company`];
    await click(SEND);
    expect(writes().slice(-3)).toEqual([`PUT ${DOSSIER}/company`, ACCEPT, SUBMIT]);
  });

  it("waits for a file on its way, and tells when it did not arrive", async () => {
    let finish: (value: unknown) => void = () => {};
    const upload = `POST ${DOSSIER}/documents/CARTAO_CNPJ`;
    answers[upload] = () => new Promise((resolve) => (finish = resolve));
    const view = await show("documentos");
    const input = within(screen.getByRole("article", { name: "Cartão CNPJ" })).getByLabelText(
      /Cartão CNPJ/,
      { selector: "input" },
    );
    fireEvent.change(input, { target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] } });
    await view.go("revisao");
    tickAll();
    await click(SEND);
    expect(writes()).toEqual([upload]);
    await act(async () => finish(new ApiError(400, RAW)));
    await settle();
    expect(writes()).toEqual([upload]);
    expect(alertText()).toContain("Um arquivo não foi enviado");
    await click(SEND);
    expect(writes()).toEqual([upload, ACCEPT, SUBMIT]);
  });

  it("sends nothing when the last completeness misses something", async () => {
    await show();
    tickAll();
    completeness = completenessBody({ brl: [{ ...missing("empresa"), rotulo: "CNPJ da empresa" }] });
    await click(SEND);
    expect(writes()).toEqual([]);
    expect(text()).toContain("Falta para enviar");
    expect(text()).toContain("CNPJ da empresa");
  });

  it("does not send after the person left the screen", async () => {
    let finish: (value: unknown) => void = () => {};
    const view = await show();
    tickAll();
    answers[ACCEPT] = () => new Promise((resolve) => (finish = resolve));
    await click(SEND);
    view.unmount();
    await act(async () => finish({}));
    await settle();
    expect(count(SUBMIT)).toBe(0);
  });

  it("asks for a new acceptance when the terms changed", async () => {
    await show();
    answers[ACCEPT] = conflict("terms_version_changed");
    terms = termsBody({ versao: 2 });
    await send();
    expect(count(SUBMIT)).toBe(0);
    expect(box(AVENIA).checked).toBe(false);
    expect([box(DECLARATION).checked, box(PLATFORM).checked]).toEqual([true, true]);
    expect(alertText()).toContain("Os termos da Avenia mudaram");
    delete answers[ACCEPT];
    tick(AVENIA);
    await click(SEND);
    expect(calls.filter(({ key }) => key === ACCEPT).at(-1)?.body).toEqual({ versao: 2, aceito: true });
    expect(count(SUBMIT)).toBe(1);
  });

  it.each([
    ["503", unavailable("terms_accept_failed")],
    ["a lost answer", LOST],
  ])("does not send when the acceptance ends in %s", async (_name, error) => {
    await show();
    answers[ACCEPT] = error;
    await send();
    expect(count(SUBMIT)).toBe(0);
    expect(count(TERMS)).toBe(2);
    expect(alertText()).toContain("Não foi possível registrar o aceite");
    expect(text()).not.toContain(RAW);
  });

  it("shows the items of a dossier_incomplete and reads the completeness again", async () => {
    await show();
    answers[SUBMIT] = conflict("dossier_incomplete", {
      faltando: [{ chave: "cpf", rotulo: "CPF", etapa: "pessoas", pessoaId: "p1" }],
    });
    const before = count(COMPLETENESS);
    await send();
    expect(button("Ana Ribeiro: CPF")).toBeTruthy();
    // One before sending, and one after the error.
    expect(count(COMPLETENESS)).toBe(before + 2);
    expect(button(SEND).disabled).toBe(true);
    await click("Ana Ribeiro: CPF");
    expect(router.push).toHaveBeenCalledWith(`${VERIFICATION}/empresa?etapa=socios`);
  });

  it("offers to prepare the acceptance when the account is not ready", async () => {
    await show();
    answers[SUBMIT] = conflict("account_not_ready");
    answers[TERMS] = conflict("account_not_ready");
    await send();
    expect(button(PREPARE).disabled).toBe(false);
    expect(count(ACCOUNT)).toBe(0);
  });

  it("asks for the acceptance again when the API does not have it", async () => {
    await show();
    answers[SUBMIT] = conflict("terms_not_accepted");
    answers[ACCEPT] = {};
    await send();
    expect(box(AVENIA).checked).toBe(false);
    expect(alertText()).toContain("Aceite os termos da Avenia");
  });

  it("reads the situation when the company was already verified", async () => {
    await show();
    answers[SUBMIT] = conflict("already_verified");
    situation = submissionBody("aprovado");
    await send();
    expect(text()).toContain("Mensagem da API: aprovado");
  });

  it("goes to the confirmation of the e-mail", async () => {
    await show();
    answers[SUBMIT] = new ApiError(403, RAW, "EMAIL_NOT_VERIFIED");
    await send();
    expect(router.replace).toHaveBeenCalledWith("/confirmar-email?reason=email_not_verified");
  });

  it("tells that the session ended", async () => {
    await show();
    answers[SUBMIT] = new ApiError(401, RAW);
    await send();
    expect(alertText()).toContain("Sua sessão terminou");
    expect(count(SITUATION)).toBe(1);
  });

  it.each([
    ["the network", LOST],
    ["a 502", new ApiError(502, RAW)],
    ["a 503", unavailable("account_unavailable")],
    ["a malformed answer", { ok: true }],
  ])("reads the situation before anything else after %s, and never repeats", async (_n, error) => {
    await show();
    answers[SUBMIT] = error;
    await send();
    expect(calls.at(-2)?.key === SITUATION || calls.at(-1)?.key === SITUATION).toBe(true);
    expect(alertText()).toContain("O envio não foi concluído");
    expect(button(SEND).disabled).toBe(false);
    await settle(60_000);
    expect(count(SUBMIT)).toBe(1);
    expect(text()).not.toContain(RAW);
  });

  it("shows the situation when the sending did arrive", async () => {
    await show();
    answers[SUBMIT] = () => {
      situation = submissionBody("em_analise");
      return LOST;
    };
    await send();
    expect(text()).toContain("Mensagem da API: em_analise");
    expect(count(SUBMIT)).toBe(1);
  });

  it("offers no new sending until the situation is known", async () => {
    await show();
    answers[SUBMIT] = LOST;
    answers[SITUATION] = LOST;
    await send();
    expect(alertText()).toContain("Não sabemos se o envio chegou");
    expect(screen.queryByRole("button", { name: SEND })).toBeNull();
    await click("Conferir a situação");
    expect(screen.queryByRole("button", { name: SEND })).toBeNull();
    delete answers[SITUATION];
    await click("Conferir a situação");
    expect(button(SEND).disabled).toBe(false);
    expect(count(SUBMIT)).toBe(1);
  });

  it.each([ACCOUNT, TERMS, ACCEPT, SITUATION, SUBMIT])(
    "says the registration is not available when %s is disabled",
    async (key) => {
      const disabled = new ApiError(404, RAW, "feature_disabled");
      if (key === ACCOUNT) answers[TERMS] = conflict("account_not_ready");
      answers[key] = disabled;
      await show();
      if (key === ACCOUNT) await click(PREPARE);
      if (key === ACCEPT || key === SUBMIT) await send();
      expect(text()).toContain("Este cadastro ainda não está disponível.");
      expect(text()).not.toContain(RAW);
    },
  );
});

describe("situation", () => {
  it.each(["enviando", "em_analise", "precisa_suporte", "aprovado"])(
    "shows only the card in %s, whatever the step and the company status",
    async (situacao) => {
      kybStatus = "UNDER_REVIEW";
      situation = submissionBody(situacao);
      await show("empresa");
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBeTruthy();
      expect(text()).toContain(`Mensagem da API: ${situacao}`);
      expect(text()).toContain("19/12/2026");
      expect(link("Voltar para a verificação").getAttribute("href")).toBe(VERIFICATION);
      expect(document.querySelectorAll("input, select, textarea")).toHaveLength(0);
      expect(count(`GET ${DOSSIER}`)).toBe(0);
      expect(router.replace).not.toHaveBeenCalled();
      expect(screen.queryAllByRole("link", { name: "Central de ajuda" })).toHaveLength(
        situacao === "precisa_suporte" ? 1 : 0,
      );
    },
  );

  it.each(["precisa_corrigir", "recusado", "expirado"])(
    "lets edit in %s, with the message, whatever the company status",
    async (situacao) => {
      kybStatus = "REJECTED";
      situation = submissionBody(situacao, { podeReenviar: true });
      const view = await show("empresa");
      expect(text()).toContain(`Mensagem da API: ${situacao}`);
      expect(document.querySelectorAll("input").length).toBeGreaterThan(0);
      expect(router.replace).not.toHaveBeenCalled();
      await view.go("revisao");
      expect(screen.queryByRole("button", { name: SEND })).toBeNull();
      await send(AGAIN);
      expect(writes()).toEqual([ACCEPT, RESEND]);
      expect(bodyOf(RESEND)).toEqual({ declaracao: true, termosVersao: "2026-12" });
      expect(text()).toContain("Mensagem da API: enviando");
    },
  );

  it("leads to the help center when it cannot be sent again", async () => {
    situation = submissionBody("recusado");
    await show();
    expect(link("Central de ajuda").href).toBe(HELP);
    expect(screen.queryByRole("button", { name: AGAIN })).toBeNull();
    expect(screen.queryByRole("button", { name: SEND })).toBeNull();
  });

  it("names the help center without a link while there is no address", async () => {
    vi.stubEnv("NEXT_PUBLIC_BRAVACHAIN_HELP_URL", "");
    situation = submissionBody("precisa_suporte");
    await show();
    expect(screen.queryByRole("link", { name: "Central de ajuda" })).toBeNull();
    expect(text()).toContain("Central de ajuda");
  });

  it("reads the situation again when it cannot be sent again anymore", async () => {
    situation = submissionBody("recusado", { podeReenviar: true });
    await show();
    answers[RESEND] = conflict("resend_unavailable");
    situation = submissionBody("recusado");
    await send(AGAIN);
    expect(count(SITUATION)).toBe(2);
    expect(alertText()).toContain("Não é possível enviar de novo agora");
    expect(screen.queryByRole("button", { name: AGAIN })).toBeNull();
  });

  it("sends to the help center when sending again needs support", async () => {
    situation = submissionBody("recusado", { podeReenviar: true });
    await show();
    answers[RESEND] = conflict("resend_needs_support");
    await send(AGAIN);
    expect(link("Central de ajuda").href).toBe(HELP);
    expect(screen.queryByRole("button", { name: AGAIN })).toBeNull();
  });

  it("goes back to the verification when nothing was sent and the status holds", async () => {
    kybStatus = "UNDER_REVIEW";
    await show();
    expect(router.replace).toHaveBeenCalledWith(VERIFICATION);
    expect(count(`GET ${DOSSIER}`)).toBe(0);
  });

  it.each([
    ["fails", new ApiError(500, RAW)],
    ["is malformed", { situacao: "outra" }],
  ])("is an error, never a permission, when it %s", async (_name, body) => {
    answers[SITUATION] = body;
    await show("empresa");
    expect(document.querySelectorAll("input")).toHaveLength(0);
    expect(text()).not.toContain(RAW);
    delete answers[SITUATION];
    await click("Tentar de novo");
    expect(document.querySelectorAll("input").length).toBeGreaterThan(0);
  });

  it("opens the steps when Avenia gives it back while the page is open", async () => {
    await show();
    await send();
    situation = submissionBody("precisa_corrigir", { podeReenviar: true });
    const before = count(COMPLETENESS);
    await settle(15_000);
    expect(text()).toContain("Mensagem da API: precisa_corrigir");
    expect(button(AGAIN)).toBeTruthy();
    expect(count(COMPLETENESS)).toBe(before + 1);
  });
});

describe("a registration sent in another tab", () => {
  const LOCKED = conflict("dossier_locked");
  const NOT_SAVED = "não foi salvo";

  it("shows the card when a field cannot be saved, and keeps what was typed", async () => {
    await show("empresa");
    situation = submissionBody("em_analise");
    answers[`PUT ${DOSSIER}/company`] = LOCKED;
    fireEvent.change(screen.getByLabelText(/Cidade/), { target: { value: "Xapuri" } });
    await settle();
    expect(text()).toContain("Mensagem da API: em_analise");
    expect(alertText()).toContain(NOT_SAVED);
    expect(document.querySelectorAll("input")).toHaveLength(0);
    expect(text()).not.toContain("já está cadastrado");
  });

  it("has the text back in the field once it can be edited again", async () => {
    await show("empresa");
    situation = submissionBody("enviando");
    answers[`PUT ${DOSSIER}/company`] = LOCKED;
    fireEvent.change(screen.getByLabelText(/Cidade/), { target: { value: "Xapuri" } });
    await settle();
    expect(alertText()).toContain(NOT_SAVED);
    delete answers[`PUT ${DOSSIER}/company`];
    situation = submissionBody("precisa_corrigir", { podeReenviar: true });
    await settle(15_000);
    expect((screen.getByLabelText(/Cidade/) as HTMLInputElement).value).toBe("Xapuri");
    await click("Tentar de novo");
    expect(calls.filter(({ key }) => key === `PUT ${DOSSIER}/company`).at(-1)?.body).toEqual({
      addressCity: "Xapuri",
    });
  });

  it("does the same for a person, without blaming the CPF", async () => {
    await show("socios");
    situation = submissionBody("em_analise");
    answers[`PATCH ${DOSSIER}/people/p1`] = LOCKED;
    await click("Editar Ana Ribeiro");
    fireEvent.change(screen.getByLabelText(/^CPF/), { target: { value: "111.444.777-35" } });
    await click("Salvar pessoa");
    expect(text()).toContain("Mensagem da API: em_analise");
    expect(alertText()).toContain(NOT_SAVED);
  });

  it("blames no CPF when the situation cannot be read", async () => {
    await show("socios");
    answers[SITUATION] = LOST;
    answers[`PATCH ${DOSSIER}/people/p1`] = LOCKED;
    await click("Editar Ana Ribeiro");
    fireEvent.change(screen.getByLabelText(/^CPF/), { target: { value: "111.444.777-35" } });
    await click("Salvar pessoa");
    expect(text()).not.toContain("Já existe uma pessoa com este CPF");
    expect(text()).toContain("Não foi possível salvar.");
  });

  it("says nothing of lost text when there is none", async () => {
    await show();
    await send();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("other languages", () => {
  it.each([
    ["en", "Send to Avenia for review"],
    ["es", "Enviar a Avenia para su análisis"],
  ] as const)("shows the review and the situation in %s", async (locale, name) => {
    const view = await show("revisao", locale);
    expect(button(name).disabled).toBe(true);
    expect(text()).not.toMatch(/companyRegistration\./);
    expect(text()).not.toContain("Pronto para todas as moedas");
    view.unmount();
    for (const situacao of ["em_analise", "recusado"]) {
      situation = submissionBody(situacao);
      const other = await show("revisao", locale);
      expect(text()).not.toMatch(/companyRegistration\./);
      other.unmount();
    }
  });

  it.each([
    ["en", "Talk to the Help Center."],
    ["es", "Habla con el Centro de ayuda."],
  ] as const)("says the situation in %s without the message of the API", async (locale, help) => {
    const { title } = LOCALES[locale].companyRegistration.situation;
    for (const situacao of ["enviando", "em_analise", "precisa_suporte", "aprovado"] as const) {
      situation = submissionBody(situacao);
      const view = await show("empresa", locale);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title[situacao]);
      expect(text()).not.toContain("Mensagem da API");
      view.unmount();
    }
    for (const situacao of ["precisa_corrigir", "recusado", "expirado"] as const) {
      for (const podeReenviar of [false, true]) {
        situation = submissionBody(situacao, { podeReenviar });
        const view = await show("empresa", locale);
        expect(screen.getByRole("heading", { level: 2, name: title[situacao] })).toBeTruthy();
        expect(text()).not.toContain("Mensagem da API");
        expect(text().includes(help)).toBe(!podeReenviar);
        view.unmount();
      }
    }
  });

  it("keeps the message and the help center in pt when it cannot be sent again", async () => {
    situation = submissionBody("recusado");
    await show("empresa");
    expect(text()).toContain("Mensagem da API: recusado");
    expect(text()).toContain("Fale com a Central de ajuda.");
  });
});
