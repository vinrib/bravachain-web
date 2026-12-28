// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import en from "@/locales/en.json";
import { ApiError } from "@/lib/client-api";
import {
  completenessBody,
  dossierBody,
  missing,
  submissionBody,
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
const RAW = "PrismaClientKnownRequestError 11222333000181";
const ADDRESS: Record<string, string> = {
  addressStreet: "street",
  addressCity: "city",
  addressState: "state",
  addressPostalCode: "postalCode",
  addressCountry: "country",
};

const COMPANY = {
  cnpj: "11222333000181",
  dataConstituicao: "2019-03-08T00:00:00.000Z",
  razaoSocial: "Nova Importadora Ltda.",
  endereco: { street: "Av. Ceará, 1450", city: "Rio Branco", state: "AC", postalCode: "69900000", country: "BR" },
  addressIsVirtual: false,
  naturezaJuridica: "Sociedade Limitada",
  employeeCount: 18,
  naicsCode: "423430",
  businessDescription: "x".repeat(200),
  website: "nova.com.br",
  companyEmail: "contato@nova.com.br",
};
const DECLARATIONS = {
  openingReason: "Pagar fornecedores",
  accountPurposes: ["payroll"],
  fundSources: ["grants"],
  avgMonthlyRevenueBand: "LT_10K",
  monthlyTxCountBand: "LT_10",
  annualRevenueUsd: "2400000",
  estimatedMonthlyVolumeUsd: "180000",
  bearerShares: false,
  actsForThirdParties: false,
  belongsToFoundation: false,
  isRegulated: false,
  notRegulatedJustification: "j".repeat(200),
  issuedToken: false,
  mainClientCountries: ["US"],
};

/** What the API has stored; the PUTs change it, as the real ones do. */
let stored: { empresa: Body; declaracoes: Body };
let puts: Array<{ path: string; body: Body }>;
/** Decides the failure of a PUT. */
let failing: (body: Body) => Error | null;
let completeness: unknown;
/** What the GET suggests; absent in the versions of the API before it. */
let sugestao: unknown;

const settle = () => act(() => vi.advanceTimersByTimeAsync(1000));
const sent = () => Object.assign({}, ...puts.map((put) => put.body)) as Body;
const text = () => document.body.textContent ?? "";

const page = (step: RegistrationStep, locale = "pt") => (
  <NextIntlClientProvider locale={locale} messages={locale === "pt" ? pt : en}>
    <CompanyRegistration step={step} />
  </NextIntlClientProvider>
);

async function show(
  step: RegistrationStep,
  over: { empresa?: Body; declaracoes?: Body } = {},
  { strict = false, locale = "pt" } = {},
) {
  const body = dossierBody(over);
  stored = { empresa: body.empresa, declaracoes: body.declaracoes };
  const view = render(page(step, locale), { wrapper: strict ? StrictMode : undefined });
  await settle();
  return {
    ...view,
    /** What the router does after a push. */
    go: async (next: RegistrationStep) => {
      view.rerender(page(next, locale));
      await settle();
    },
  };
}

/** The control: an open list of options has the same label. */
const field = (name: string | RegExp) =>
  screen.getByLabelText(name, { selector: "input, select, textarea" }) as HTMLInputElement;
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(field(name), { target: { value } });
const leave = (name: string | RegExp) => fireEvent.blur(field(name));
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const group = (name: string | RegExp) => within(screen.getByRole("group", { name }));
const answer = (question: string | RegExp, option: "Sim" | "Não") =>
  fireEvent.click(within(screen.getByRole("radiogroup", { name: question })).getByLabelText(option));
const errorOf = (name: string | RegExp) => {
  const input = field(name);
  if (input.getAttribute("aria-invalid") !== "true") return null;
  return (input.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent)
    .join(" ");
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-27T15:00:00Z") });
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  puts = [];
  sugestao = undefined;
  failing = () => null;
  completeness = completenessBody({ brl: [missing("empresa"), missing("declaracoes")] });
  apiFetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/kyc/status") return { localKycStatus: "APPROVED", accountType: "COMPANY" };
    if (path === "/v1/onboarding/status") {
      return {
        kybStatus: "PENDING",
        kybSubmittedAt: null,
        kybApprovedAt: null,
        kybRejectedReason: null,
        documents: [],
        missingDocuments: [],
      };
    }
    if (path === `${DOSSIER}/submission`) return submissionBody();
    if (path === `${DOSSIER}/completeness`) return completeness;
    if (init?.method === "PUT") {
      const body = JSON.parse(String(init.body)) as Body;
      puts.push({ path, body });
      const failure = failing(body);
      if (failure) throw failure;
      const section = path.endsWith("/company") ? stored.empresa : stored.declaracoes;
      for (const [key, value] of Object.entries(body)) {
        if (key in ADDRESS) (section.endereco as Body)[ADDRESS[key]!] = value;
        else section[key] = value;
      }
    }
    return {
      ...structuredClone(stored),
      sugestao,
      pessoas: [],
      documentosEmpresa: [],
      lockedFields: [],
    };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("suggestion from the account", () => {
  const SUGGESTED = { razaoSocial: "Nova Importadora Ltda.", cnpj: "11222333000181" };
  const use = (name: string) => screen.queryByRole("button", { name: `Usar em ${name}` });

  it("is shown below the empty fields, and fills in and saves nothing by itself", async () => {
    sugestao = SUGGESTED;
    await show("empresa");
    expect(text()).toContain("Do seu cadastro: 11.222.333/0001-81 · Usar");
    expect(text()).toContain("Do seu cadastro: Nova Importadora Ltda. · Usar");
    expect(field("CNPJ").value + field("Razão social").value).toBe("");
    type("Cidade", "Rio Branco");
    await settle();
    expect(sent()).toEqual({ addressCity: "Rio Branco", addressCountry: "BR" });
  });

  it("fills in and saves only the field whose Usar was pressed", async () => {
    sugestao = SUGGESTED;
    await show("empresa");
    fireEvent.click(use("CNPJ")!);
    expect(field("CNPJ").value).toBe("11.222.333/0001-81");
    expect(document.activeElement).toBe(field("CNPJ"));
    await settle();
    expect(sent()).toEqual({ cnpj: "11222333000181" });
    expect(use("CNPJ")).toBeNull();
    fireEvent.click(use("Razão social")!);
    await settle();
    expect(sent()).toEqual(SUGGESTED);
    expect(use("Razão social")).toBeNull();
  });

  it("is not over something typed, even if it is not a value yet", async () => {
    sugestao = SUGGESTED;
    await show("empresa", { empresa: { razaoSocial: "Outra" } });
    expect(use("Razão social")).toBeNull();
    type("CNPJ", "11.2");
    expect(use("CNPJ")).toBeNull();
    type("CNPJ", "");
    expect(use("CNPJ")).not.toBeNull();
  });

  it.each([
    ["absent", undefined],
    ["null", null],
    ["of nulls", { razaoSocial: null, cnpj: null }],
    ["without the keys", {}],
    ["blank or not a CNPJ", { razaoSocial: "  ", cnpj: "123" }],
  ])("is not there when %s", async (_name, value) => {
    sugestao = value;
    await show("empresa");
    expect(field("CNPJ")).toBeTruthy();
    expect(text()).not.toContain("Do seu cadastro");
  });
});

describe("a field that cannot be saved", () => {
  it("stays on the screen, with its error only after it is left, and the others are saved", async () => {
    await show("empresa");
    type("CNPJ", "11.222");
    type("Cidade", "Rio Branco");
    expect(errorOf("CNPJ")).toBeNull();
    await settle();
    expect(sent()).toEqual({ addressCity: "Rio Branco", addressCountry: "BR" });
    expect(field("CNPJ").value).toBe("11.222");
    expect(text()).toContain("Corrija o campo marcado para salvar tudo");
    expect(text()).not.toContain("Salvo automaticamente");
    leave("CNPJ");
    expect(errorOf("CNPJ")).toContain("Confira o CNPJ");
    type("CNPJ", "11222333000181");
    await settle();
    expect(sent().cnpj).toBe("11222333000181");
    expect(errorOf("CNPJ")).toBeNull();
    expect(text()).toContain("Salvo automaticamente");
  });

  it.each([
    ["Voltar", `${VERIFICATION}/empresa?etapa=inicio`],
    ["Salvar e continuar depois", VERIFICATION],
  ])("is warned about on %s", async (name, href) => {
    await show("empresa");
    type("CNPJ", "11.222");
    // A real click on a button takes the focus out of the field.
    leave("CNPJ");
    type("Cidade", "Rio Branco");
    click(name);
    await settle();
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain(
      "Um campo não foi salvo porque está incompleto",
    );
    expect(sent()).toMatchObject({ addressCity: "Rio Branco" });
    click("Corrigir");
    expect(document.activeElement).toBe(field("CNPJ"));
    expect(errorOf("CNPJ")).toContain("Confira o CNPJ");
    expect(screen.queryByRole("alert")).toBeNull();

    click(name);
    await settle();
    click("Sair assim mesmo");
    expect(router.push).toHaveBeenCalledExactlyOnceWith(href);
  });

  it("is still there after going to another step and back", async () => {
    const view = await show("empresa");
    type("CNPJ", "11.222");
    await view.go("atividade");
    expect(text()).toContain("Corrija o campo marcado para salvar tudo");
    click("Ir para o campo");
    expect(router.push).toHaveBeenCalledWith(`${VERIFICATION}/empresa?etapa=empresa`);
    await view.go("empresa");
    expect(field("CNPJ").value).toBe("11.222");
    expect(document.activeElement).toBe(field("CNPJ"));
    expect(errorOf("CNPJ")).toContain("Confira o CNPJ");
  });

  it("shows a 409 in the CNPJ and saves the rest", async () => {
    failing = (body) => ("cnpj" in body ? new ApiError(409, RAW) : null);
    await show("empresa");
    type("CNPJ", "11222333000181");
    type("Cidade", "Rio Branco");
    await settle();
    expect(errorOf("CNPJ")).toContain("Este CNPJ já está cadastrado em outra conta.");
    expect(errorOf("Cidade")).toBeNull();
    expect((stored.empresa.endereco as Body).city).toBe("Rio Branco");
    expect(text()).not.toContain("Prisma");
  });

  it.each([
    ["empresa", "Site", "nova.com.br", "website"],
    ["empresa", "Cidade", "Rio Branco", "addressCity"],
    ["atividade", "Por que a empresa quer abrir a conta?", "Pagar", "openingReason"],
  ] as const)("in %s, a 409 in %s does not speak of the CNPJ", async (step, name, value, key) => {
    failing = (body) => (key in body ? new ApiError(409, RAW) : null);
    await show(step);
    type(name, value);
    await settle();
    expect(errorOf(name)).toContain("não foi aceito");
    expect(text()).not.toContain("Este CNPJ já está cadastrado");
  });

  it("shows a 400 in the field at fault and saves the rest", async () => {
    failing = (body) => ("website" in body ? new ApiError(400, RAW) : null);
    await show("empresa");
    type("Site", "nova");
    type("Cidade", "Rio Branco");
    type("Razão social", "Nova");
    await settle();
    expect(errorOf("Site")).toContain("não foi aceito");
    expect(field("Site").value).toBe("nova");
    expect(stored.empresa).toMatchObject({ razaoSocial: "Nova", website: null });
    expect(text()).toContain("Corrija o campo marcado para salvar tudo");
    expect(text()).not.toContain("Prisma");
  });

  it("asks to sign in again on a 401, keeping the text", async () => {
    failing = () => new ApiError(401, RAW);
    await show("empresa");
    type("Cidade", "Rio Branco");
    await settle();
    expect(text()).toContain("Entre de novo");
    expect(field("Cidade").value).toBe("Rio Branco");
    click("Voltar");
    await settle();
    expect(router.push).not.toHaveBeenCalled();
    failing = () => null;
    click("Tentar de novo");
    await settle();
    expect(sent()).toMatchObject({ addressCity: "Rio Branco" });
    expect(text()).toContain("Salvo automaticamente");
  });
});

describe("company step", () => {
  it("saves nothing just by being opened, and answers nothing for the person", async () => {
    await show("empresa");
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(puts).toEqual([]);
    expect(field("País").value).toBe("Brasil");
    expect(screen.getAllByRole("radio").filter((r) => (r as HTMLInputElement).checked)).toEqual([]);
    expect(field("Natureza jurídica").value).toBe("");
    expect(text()).toContain("Escolha uma opção");
  });

  it("stores each field in the format of the API", async () => {
    await show("empresa");
    type("CNPJ", "12abc34501de35");
    type("Data de constituição", "08032019");
    type("Razão social", " Nova Importadora Ltda. ");
    type("Rua, número e complemento", "Av. Ceará, 1450");
    type("Cidade", "Rio Branco");
    type("Estado", "AC");
    type("CEP", "69900000");
    answer(/Este endereço é virtual/, "Não");
    type("Natureza jurídica", "Sociedade Limitada Unipessoal");
    type("Nº de funcionários", "0");
    type("Site", "nova.com.br");
    type("E-mail da empresa", "contato@nova.com.br");
    type("Atividade principal", "computadores");
    fireEvent.keyDown(field("Atividade principal"), { key: "Enter" });
    type("O que a empresa faz?", "Curto");
    expect(field("CNPJ").value).toBe("12.ABC.345/01DE-35");
    expect(field("Data de constituição").value).toBe("08/03/2019");
    expect(field("CEP").value).toBe("69900-000");
    await settle();
    expect(puts.every((put) => put.path === `${DOSSIER}/company`)).toBe(true);
    expect(sent()).toEqual({
      cnpj: "12ABC34501DE35",
      dataConstituicao: "2019-03-08",
      razaoSocial: "Nova Importadora Ltda.",
      addressStreet: "Av. Ceará, 1450",
      addressCity: "Rio Branco",
      addressState: "AC",
      addressPostalCode: "69900000",
      addressCountry: "BR",
      addressIsVirtual: false,
      naturezaJuridica: "Sociedade Limitada Unipessoal",
      employeeCount: 0,
      website: "nova.com.br",
      companyEmail: "contato@nova.com.br",
      naicsCode: "423430",
      businessDescription: "Curto",
    });
    expect(text()).toContain("5 / mínimo 200");
  });

  it("asks for a free state and postal code outside Brazil", async () => {
    await show("empresa", { empresa: COMPANY });
    expect(field("Estado").tagName).toBe("SELECT");
    type("País", "reino unido");
    fireEvent.keyDown(field("País"), { key: "Enter" });
    expect(field("Estado").tagName).toBe("INPUT");
    type("Estado", "England");
    type("Código postal", "SW1A 1AA");
    await settle();
    expect(sent()).toEqual({
      addressCountry: "GB",
      addressState: "England",
      addressPostalCode: "SW1A 1AA",
    });
  });

  it("keeps unknown values that came from the API", async () => {
    await show("empresa", {
      empresa: { ...COMPANY, naturezaJuridica: "Cooperativa", naicsCode: "999990", endereco: { ...COMPANY.endereco, state: "Acre", country: "ZZ" } },
    });
    expect(field("Natureza jurídica").value).toBe("Cooperativa");
    expect(field("Atividade principal").value).toBe("999990");
    expect(field("País").value).toBe("ZZ");
    type("Cidade", "Xapuri");
    await settle();
    expect(sent()).toEqual({ addressCity: "Xapuri" });
  });

  it("takes a code the person already knows", async () => {
    await show("empresa");
    click("Já sei o código");
    type("Código da atividade", "42343");
    await settle();
    expect(puts).toEqual([]);
    type("Código da atividade", "423430");
    await settle();
    expect(sent()).toEqual({ naicsCode: "423430" });
    click("Buscar pelo nome");
    expect(field("Atividade principal").value).toContain("423430");
    expect(field("Atividade principal").value).toContain("Atacado de computadores");
  });

  it("blocks Continuar with the reason of the first missing field, then lets go", async () => {
    await show("empresa", { empresa: { ...COMPANY, addressIsVirtual: null, employeeCount: null } });
    expect(button("Continuar").disabled).toBe(true);
    expect(text()).toContain("Responda se o endereço é virtual para continuar");
    answer(/Este endereço é virtual/, "Sim");
    expect(text()).toContain("Informe o número de funcionários para continuar");
    type("Nº de funcionários", "0");
    expect(button("Continuar").disabled).toBe(false);
    click("Continuar");
    await settle();
    expect(sent()).toEqual({ addressIsVirtual: true, employeeCount: 0 });
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`${VERIFICATION}/empresa?etapa=atividade`);
  });

  it("is not blocked by the site and the e-mail, but says what the API still misses", async () => {
    completeness = completenessBody({
      intl: [
        { ...missing("empresa", "site"), rotulo: "Site da empresa" },
        { ...missing("empresa", "email"), rotulo: "E-mail da empresa" },
      ],
    });
    const view = await show("empresa", { empresa: { ...COMPANY, website: null, companyEmail: null } });
    expect(button("Continuar").disabled).toBe(false);
    const listed = () => screen.getByRole("note").textContent;
    expect(listed()).toContain("Site da empresa");
    expect(listed()).toContain("E-mail da empresa");
    await view.go("atividade");
    expect(listed()).toContain("Site da empresa");
    expect(screen.queryByRole("button", { name: /Voltar para Empresa/ })).toBeNull();
  });

  it("stores Brazil on Continuar when the address had no country", async () => {
    await show("empresa", { empresa: { ...COMPANY, endereco: { ...COMPANY.endereco, country: null } } });
    expect(puts).toEqual([]);
    click("Continuar");
    await settle();
    expect(sent()).toEqual({ addressCountry: "BR" });
  });
});

describe("reading the completeness of a step filled in", () => {
  const reads = () =>
    apiFetchMock.mock.calls.filter(([path]) => path === `${DOSSIER}/completeness`).length;

  it("happens once for each time it is saved", async () => {
    await show("empresa", { empresa: COMPANY });
    const start = reads();
    type("Cidade", "Xapuri");
    await settle();
    expect(reads()).toBe(start + 1);
    type("Cidade", "Brasileia");
    await settle();
    expect(reads()).toBe(start + 2);
  });

  it("happens once on Continuar, which saves and changes the step", async () => {
    const view = await show("empresa", { empresa: COMPANY, declaracoes: DECLARATIONS });
    const start = reads();
    type("Cidade", "Xapuri");
    click("Continuar");
    await settle();
    expect(router.push).toHaveBeenCalledTimes(1);
    await view.go("atividade");
    expect(reads()).toBe(start + 1);
  });

  it("happens once when the browser changes the step with something to save", async () => {
    const view = await show("empresa", { empresa: COMPANY, declaracoes: DECLARATIONS });
    const start = reads();
    type("Cidade", "Xapuri");
    await view.go("atividade");
    expect(sent()).toEqual({ addressCity: "Xapuri" });
    expect(reads()).toBe(start + 1);
  });

  it("goes on happening after a change of step that was given up", async () => {
    failing = (body) => ("website" in body ? new ApiError(500, RAW) : null);
    await show("empresa", { empresa: COMPANY });
    type("Site", "x.com.br");
    click("Continuar");
    await settle();
    expect(router.push).not.toHaveBeenCalled();
    failing = () => null;
    const start = reads();
    click("Tentar de novo");
    await settle();
    expect(reads()).toBe(start + 1);
  });
});

const PURPOSES = /Para que vai usar a conta/;

describe("activity step", () => {
  it("saves nothing just by being opened, and no declaration comes answered", async () => {
    await show("atividade");
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(puts).toEqual([]);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios).toHaveLength(10);
    expect(radios.some((radio) => radio.checked)).toBe(false);
    expect(field("Transações por mês").value).toBe("");
    expect(field(/Faturamento médio mensal/).value).toBe("");
    expect(field(/Faturamento anual estimado/).value).toBe("");
  });

  it("keeps the principal first in the stored list", async () => {
    await show("atividade");
    const purposes = group(PURPOSES);
    const principal = () => screen.queryByRole("combobox", { name: /Principal.*Para que/ }) as HTMLSelectElement;
    fireEvent.click(purposes.getByLabelText(/Folha de pagamento/));
    expect(principal()).toBeNull();
    fireEvent.click(purposes.getByLabelText(/Investimentos/));
    fireEvent.click(purposes.getByLabelText(/Outro/));
    await settle();
    expect(stored.declaracoes.accountPurposes).toEqual(["payroll", "investment_purposes", "other"]);
    fireEvent.change(principal(), { target: { value: "other" } });
    await settle();
    expect(stored.declaracoes.accountPurposes).toEqual(["other", "payroll", "investment_purposes"]);
    fireEvent.click(purposes.getByLabelText(/Outro/));
    await settle();
    expect(stored.declaracoes.accountPurposes).toEqual(["payroll", "investment_purposes"]);
    expect(principal().value).toBe("payroll");
  });

  it("keeps unknown choices that came from the API", async () => {
    await show("atividade", {
      declaracoes: {
        accountPurposes: ["antigo", "payroll"],
        avgMonthlyRevenueBand: "OLD_BAND",
        mainClientCountries: ["ZZ"],
      },
    });
    expect((group(PURPOSES).getByLabelText(/antigo/) as HTMLInputElement).checked).toBe(true);
    expect(field(/Faturamento médio mensal/).value).toBe("OLD_BAND");
    expect(screen.getByRole("button", { name: "Remover ZZ" })).toBeTruthy();
    fireEvent.click(group(PURPOSES).getByLabelText(/Investimentos/));
    await settle();
    expect(sent()).toEqual({ accountPurposes: ["antigo", "payroll", "investment_purposes"] });
  });

  it("takes amounts with thousands, 0 where it is valid, and empty as missing", async () => {
    await show("atividade", { declaracoes: DECLARATIONS });
    const annual = /Faturamento anual estimado/;
    expect(field(annual).value).toBe("2.400.000");
    type(annual, "");
    leave(annual);
    expect(errorOf(annual)).toContain(
      "Informe o faturamento anual estimado. Se ainda não houver, informe 0.",
    );
    expect(text()).toContain("Informe os valores em dólares para continuar");
    type(annual, "0");
    type(/Volume mensal estimado/, "1234567");
    expect(field(/Volume mensal estimado/).value).toBe("1.234.567");
    await settle();
    expect(sent()).toEqual({ annualRevenueUsd: 0, estimatedMonthlyVolumeUsd: 1234567 });
    expect(button("Continuar").disabled).toBe(false);
    type(/Volume mensal estimado/, "0");
    leave(/Volume mensal estimado/);
    expect(errorOf(/Volume mensal estimado/)).toContain("maior que zero");
    expect(button("Continuar").disabled).toBe(true);
  });

  it("shows stored cents and does not touch them", async () => {
    await show("atividade", { declaracoes: { ...DECLARATIONS, annualRevenueUsd: "2400000.50" } });
    const annual = /Faturamento anual estimado/;
    expect(field(annual).value).toBe("2.400.000,50");
    fireEvent.focus(field(annual));
    leave(annual);
    await settle();
    expect(puts).toEqual([]);
    expect(errorOf(annual)).toBeNull();
  });

  it("hides the block of the other answer without erasing it", async () => {
    await show("atividade", { declaracoes: DECLARATIONS });
    const regulated = "É regulada por alguma autoridade financeira?";
    const thirdParties = "Recebe ou paga em nome de outras empresas ou pessoas?";
    answer(regulated, "Sim");
    expect(screen.queryByLabelText("Por que a empresa não é regulada")).toBeNull();
    type("Tipo de licença", "Instituição de pagamento");
    answer(thirdParties, "Sim");
    type("Como a empresa vai usar a conta", "Meu texto");
    expect(text()).toContain("O acordo de sócios será pedido na etapa de documentos.");
    await settle();
    answer(thirdParties, "Não");
    answer(regulated, "Não");
    expect(screen.queryByLabelText("Tipo de licença")).toBeNull();
    expect(text()).not.toContain("acordo de sócios");
    await settle();
    expect(field("Por que a empresa não é regulada").value).toBe("j".repeat(200));
    expect(stored.declaracoes).toMatchObject({
      isRegulated: false,
      licenseType: "Instituição de pagamento",
      accountUseDescription: "Meu texto",
      notRegulatedJustification: "j".repeat(200),
    });
    answer(regulated, "Sim");
    answer(thirdParties, "Sim");
    expect(field("Tipo de licença").value).toBe("Instituição de pagamento");
    expect(field("Como a empresa vai usar a conta").value).toBe("Meu texto");
  });

  it("adds and removes countries by keyboard", async () => {
    await show("atividade", { declaracoes: { mainClientCountries: ["US"] } });
    const countries = /Principais países dos clientes/;
    type(countries, "china");
    fireEvent.keyDown(field(countries), { key: "Enter" });
    expect(field(countries).value).toBe("");
    type(countries, "estados unidos");
    expect(screen.queryByRole("option", { name: "Estados Unidos" })).toBeNull();
    click("Remover Estados Unidos");
    await settle();
    expect(sent()).toEqual({ mainClientCountries: ["CN"] });
  });

  it("goes on with every answer given, whatever it is, and no opinion on it", async () => {
    await show("atividade", { declaracoes: { ...DECLARATIONS, issuedToken: null } });
    const before = text();
    expect(before).toContain("Responda se a empresa emitiu token próprio para continuar");
    answer("Emitiu token próprio?", "Sim");
    answer("A empresa tem ações ao portador?", "Sim");
    expect(screen.queryByRole("alert")).toBeNull();
    click("Continuar");
    await settle();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`${VERIFICATION}/empresa?etapa=socios`);
  });
});

describe("in any case", () => {
  it("works in StrictMode: one read shown, nothing saved on opening, each edit once", async () => {
    await show("empresa", { empresa: { razaoSocial: "Nova" } }, { strict: true });
    expect(puts).toEqual([]);
    type("Razão social", "Nova Importadora");
    await settle();
    expect(puts.map((put) => put.body)).toEqual([{ razaoSocial: "Nova Importadora" }]);
    expect(text()).toContain("Salvo automaticamente");
  });

  it("speaks the language of the screen", async () => {
    await show("atividade", { declaracoes: DECLARATIONS }, { locale: "en" });
    expect(screen.getByRole("button", { name: "Remove United States" })).toBeTruthy();
    expect((screen.getByLabelText(/Estimated annual revenue/) as HTMLInputElement).value).toBe("2,400,000");
  });

  it("leaves what was typed out of the storage, the URL and the console", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m));
    failing = (body) => ("cnpj" in body ? new ApiError(409, RAW) : null);
    await show("empresa");
    type("CNPJ", "11222333000181");
    type("Razão social", "SEGREDO");
    click("Salvar e continuar depois");
    await settle();
    click("Sair assim mesmo");
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(window.location.href + JSON.stringify(router.push.mock.calls)).not.toMatch(/SEGREDO|11222333/);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it.each(["empresa", "atividade"] as const)("ties every control of %s to a label", async (step) => {
    await show(step, { empresa: COMPANY, declaracoes: { ...DECLARATIONS, isRegulated: true, actsForThirdParties: true } });
    for (const control of document.querySelectorAll<HTMLInputElement>("input, select, textarea")) {
      const named = control.labels?.length || control.getAttribute("aria-labelledby");
      expect(named, control.id).toBeTruthy();
      for (const id of (control.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean)) {
        expect(document.getElementById(id), id).not.toBeNull();
      }
    }
    const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
