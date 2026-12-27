import { describe, expect, it } from "vitest";
import { countryCodes, countryName } from "@/lib/countries";
import { searchOptions } from "@/lib/search";
import { ACTIVITIES } from "./activities";
import {
  ACCOUNT_PURPOSES,
  FUND_SOURCES,
  setPrincipal,
  toggleChoice,
} from "./choices";
import { parseDossier, type Dossier } from "./dossier";
import { dossierBody } from "./dossier.fixtures";
import { companyBlocker, declarationsBlocker, missingLabels } from "./requirements";
import { parseCompleteness } from "./dossier";
import { completenessBody, missing } from "./dossier.fixtures";

describe("the first of the list is the principal", () => {
  it("is the first choice; the next ones go to the end", () => {
    expect(toggleChoice([], "b")).toEqual(["b"]);
    expect(toggleChoice(["b"], "a")).toEqual(["b", "a"]);
    expect(toggleChoice(["b", "a"], "c")).toEqual(["b", "a", "c"]);
  });

  it("moves to the start when chosen, keeping the order of the others", () => {
    expect(setPrincipal(["a", "b", "c", "d"], "c")).toEqual(["c", "a", "b", "d"]);
    expect(setPrincipal(["a", "b"], "a")).toEqual(["a", "b"]);
  });

  it("gives its place to the next one when unchecked", () => {
    expect(toggleChoice(["a", "b", "c"], "a")).toEqual(["b", "c"]);
    expect(toggleChoice(["a", "b", "c"], "b")).toEqual(["a", "c"]);
    expect(toggleChoice(["a"], "a")).toEqual([]);
  });

  it("lists every value the API takes, once", () => {
    expect(new Set(ACCOUNT_PURPOSES).size).toBe(13);
    expect(new Set(FUND_SOURCES).size).toBe(11);
  });
});

describe("activity search", () => {
  const find = (query: string) => searchOptions(ACTIVITIES, query).map((option) => option.value);

  it("has the 38 activities, each with its own six digit code", () => {
    expect(ACTIVITIES).toHaveLength(38);
    expect(new Set(ACTIVITIES.map((a) => a.value)).size).toBe(38);
    expect(ACTIVITIES.every((a) => /^\d{6}$/.test(a.value))).toBe(true);
  });

  it("finds what the design shows for importação, with or without accents and capitals", () => {
    const expected = ["423990", "424990", "425120", "423430"];
    for (const query of ["importação", "importacao", "IMPORTAÇÃO"]) {
      expect(find(query)).toEqual(expected);
    }
  });

  it.each([
    ["café", "311920"],
    ["software", "541511"],
    ["remedio", "424210"],
    ["peças de carro", "423120"],
    ["42343", "423430"],
    ["hotel", "721110"],
  ])("finds %s", (query, code) => {
    expect(find(query)).toContain(code);
  });

  it("finds nothing for what is not there, and everything for nothing", () => {
    expect(find("xyzxyz")).toEqual([]);
    expect(find(" ")).toHaveLength(38);
  });
});

describe("countries", () => {
  it("are two capital letters, named in the language of the screen", () => {
    expect(countryCodes.length).toBe(249);
    expect(countryCodes.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true);
    expect(countryName("US", "pt")).toBe("Estados Unidos");
    expect(countryName("US", "en")).toBe("United States");
    expect(countryName("DE", "es")).toBe("Alemania");
  });

  it("shows an unknown code as it is", () => {
    expect(countryName("ZZX", "pt")).toBe("ZZX");
    expect(countryName("QQ", "pt")).toBe("QQ");
  });

  it("has a name for every code", () => {
    for (const code of countryCodes) expect(countryName(code, "pt")).not.toBe(code);
  });
});

const TODAY = "2026-12-27";
const COMPANY = {
  cnpj: "11222333000181",
  dataConstituicao: "2019-03-08",
  razaoSocial: "Nova",
  endereco: { street: "Rua A", city: "Rio Branco", state: "AC", postalCode: "69900000", country: "BR" },
  addressIsVirtual: false,
  naturezaJuridica: "Sociedade Limitada",
  employeeCount: 0,
  naicsCode: "423430",
  businessDescription: "x".repeat(200),
};
const DECLARATIONS = {
  openingReason: "Pagar",
  accountPurposes: ["payroll"],
  fundSources: ["grants"],
  avgMonthlyRevenueBand: "LT_10K",
  monthlyTxCountBand: "LT_10",
  annualRevenueUsd: "0",
  estimatedMonthlyVolumeUsd: "1",
  bearerShares: false,
  actsForThirdParties: false,
  belongsToFoundation: true,
  isRegulated: false,
  notRegulatedJustification: "x".repeat(200),
  issuedToken: false,
  mainClientCountries: ["US"],
};
const dossier = (empresa: object, declaracoes: object): Dossier =>
  parseDossier(dossierBody({ empresa: { ...empresa }, declaracoes: { ...declaracoes } }))!;

describe("what blocks the next step", () => {
  const company = (over: object = {}, problems = {}) =>
    companyBlocker(dossier({ ...COMPANY, ...over }, {}).empresa, problems, TODAY);
  const declarations = (over: object = {}, problems = {}) =>
    declarationsBlocker(dossier({}, { ...DECLARATIONS, ...over }).declaracoes, problems, "pt");

  it("is nothing with the company filled in, even without site and e-mail", () => {
    expect(company()).toBeNull();
    expect(company({}, { website: { reason: "refused" }, companyEmail: { reason: "refused" } })).toBeNull();
  });

  it.each([
    ["cnpj", { cnpj: null, dataConstituicao: null }],
    ["cnpj", { cnpj: "11222333000182" }],
    ["dataConstituicao", { dataConstituicao: null }],
    ["razaoSocial", { razaoSocial: " " }],
    ["addressPostalCode", { endereco: { ...COMPANY.endereco, postalCode: "699" } }],
    ["addressIsVirtual", { addressIsVirtual: null }],
    ["employeeCount", { employeeCount: null }],
    ["naicsCode", { naicsCode: null }],
    ["businessDescription", { businessDescription: ` ${"x".repeat(199)} ` }],
  ])("is %s, the first one missing", (field, over) => {
    expect(company(over)).toBe(field);
  });

  it("is a field that was not saved", () => {
    expect(company({}, { cnpj: { reason: "conflict" } })).toBe("cnpj");
    expect(declarations({}, { openingReason: { reason: "format", text: "" } })).toBe("openingReason");
  });

  it("takes a free postal code outside Brazil", () => {
    expect(company({ endereco: { ...COMPANY.endereco, country: "GB", postalCode: "SW1A" } })).toBeNull();
  });

  it("is nothing with the declarations answered, whatever the answers", () => {
    expect(declarations()).toBeNull();
    expect(
      declarations({ isRegulated: true, licenseType: "X", licenseCountry: "US", notRegulatedJustification: null }),
    ).toBeNull();
    expect(
      declarations({ actsForThirdParties: true, accountUseDescription: "x".repeat(400) }),
    ).toBeNull();
    expect(declarations({ annualRevenueUsd: "2400000.50" })).toBeNull();
  });

  it.each([
    ["annualRevenueUsd", { annualRevenueUsd: null }],
    ["estimatedMonthlyVolumeUsd", { estimatedMonthlyVolumeUsd: null }],
    ["bearerShares", { bearerShares: null, issuedToken: null }],
    ["issuedToken", { issuedToken: null }],
    ["notRegulatedJustification", { notRegulatedJustification: "curto" }],
    ["licenseType", { isRegulated: true }],
    ["licenseCountry", { isRegulated: true, licenseType: "X" }],
    ["accountUseDescription", { actsForThirdParties: true, accountUseDescription: "x".repeat(399) }],
    ["mainClientCountries", { mainClientCountries: [] }],
  ])("is %s in the declarations", (field, over) => {
    expect(declarations(over)).toBe(field);
  });
});

describe("what the API still misses in a step", () => {
  const item = (chave: string, rotulo: string, etapa = "empresa") => ({ ...missing(etapa, chave), rotulo });

  it("lists its labels once, without the prerequisite of level 1", () => {
    const body = parseCompleteness(
      completenessBody({
        usd: [item("site", "Site da empresa"), item("pre_requisito_nivel1", "Nível 1")],
        intl: [item("site", "Site da empresa"), item("email", "E-mail da empresa"), item("x", "X", "declaracoes")],
      }),
    );
    expect(missingLabels(body, "empresa")).toEqual(["Site da empresa", "E-mail da empresa"]);
    expect(missingLabels(body, "atividade")).toEqual(["X"]);
    expect(missingLabels(body, "revisao")).toEqual([]);
    expect(missingLabels(null, "empresa")).toEqual([]);
  });
});
