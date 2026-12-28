import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client-api";

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

import {
  createPerson,
  deletePerson,
  getDossier,
  getDossierCompleteness,
  isDossierDisabled,
  onDossierLocked,
  parseCompleteness,
  parseDossier,
  saveCompany,
  saveDeclarations,
  setTermsPerson,
  updatePerson,
  uploadCompanyDocument,
  uploadPersonDocument,
  writesSettled,
} from "./dossier";
import { missingLabels, missingOfPerson, missingToSend } from "./requirements";
import {
  completedSteps,
  FILLED_STEPS_TOTAL,
  firstIncompleteStep,
  hasSavedData,
  parseStep,
} from "./registration-steps";
import {
  completenessBody,
  documentBody,
  dossierBody,
  missing,
  personBody,
} from "./dossier.fixtures";

const request = () => {
  const [path, init] = apiFetchMock.mock.calls[0]!;
  return { path, method: init.method, body: JSON.parse(init.body) };
};

beforeEach(() => vi.clearAllMocks());

describe("reading the dossier", () => {
  it("reads the documented body, with civil dates and decimals as text", async () => {
    apiFetchMock.mockResolvedValue(
      dossierBody({
        empresa: { razaoSocial: "Nova", dataConstituicao: "2019-03-08T00:00:00.000Z" },
        declaracoes: { annualRevenueUsd: "2400000.5", estimatedMonthlyVolumeUsd: "180000" },
      }),
    );
    const dossier = await getDossier();
    expect(apiFetchMock).toHaveBeenCalledWith("/v1/onboarding/dossier");
    expect(dossier.empresa.dataConstituicao).toBe("2019-03-08");
    expect(dossier.declaracoes.annualRevenueUsd).toBe("2400000.5");
    expect(dossier.declaracoes.estimatedMonthlyVolumeUsd).toBe("180000");
  });

  it("reads the documents of the company, with civil dates and the size", () => {
    const documentosEmpresa = [
      documentBody("COMPROVANTE_CAPACIDADE_FINANCEIRA", {
        personId: null,
        referenceDate: "2025-12-31T00:00:00.000Z",
      }),
    ];
    expect(parseDossier({ ...dossierBody(), documentosEmpresa })!.documentosEmpresa).toEqual([
      {
        id: "doc-COMPROVANTE_CAPACIDADE_FINANCEIRA",
        type: "COMPROVANTE_CAPACIDADE_FINANCEIRA",
        issuedAt: null,
        referenceDate: "2025-12-31",
        sizeBytes: 10,
      },
    ]);
  });

  it.each([
    [undefined, { razaoSocial: null, cnpj: null }],
    [{ razaoSocial: " Nova ", cnpj: 1 }, { razaoSocial: "Nova", cnpj: null }],
  ])("takes an absent suggestion as none: %j", (sugestao, expected) => {
    expect(parseDossier({ ...dossierBody(), sugestao })!.sugestao).toEqual(expected);
  });

  it.each([
    ["issuedAt", { issuedAt: "2026-12-02" }, "?issuedAt=2026-12-02"],
    ["referenceDate", { referenceDate: "2025-12-31" }, "?referenceDate=2025-12-31"],
    ["no date", {}, ""],
  ])("sends a file of the company with %s and no person", async (_name, date, query) => {
    apiFetchMock.mockResolvedValue({ documentId: "d1", type: "X", sizeBytes: 1, ...date });
    const file = new File(["x"], "SEGREDO.pdf", { type: "application/pdf" });
    expect(await uploadCompanyDocument("X", file, date)).toEqual({
      id: "d1",
      type: "X",
      issuedAt: null,
      referenceDate: null,
      sizeBytes: 1,
      ...date,
    });
    const [path, init] = apiFetchMock.mock.calls[0]!;
    expect(path).toBe(`/v1/onboarding/dossier/documents/X${query}`);
    expect([...(init.body as FormData).keys()]).toEqual(["file"]);
  });

  it.each([
    ["null", null],
    ["an empty object", {}],
    ["a list", []],
    ["no company", { ...dossierBody(), empresa: undefined }],
    ["a field missing", dossierBody({ empresa: { cnpj: undefined } })],
    ["a number as text", dossierBody({ empresa: { employeeCount: "18" } })],
    ["a broken date", dossierBody({ empresa: { dataConstituicao: "ontem" } })],
    ["the address missing", dossierBody({ empresa: { endereco: null } })],
    ["purposes that are not a list", dossierBody({ declaracoes: { accountPurposes: null } })],
    ["yes/no as text", dossierBody({ declaracoes: { bearerShares: "nao" } })],
    ["people that are not a list", { ...dossierBody(), pessoas: {} }],
    ["a person without id", { ...dossierBody(), pessoas: [personBody({ id: undefined })] }],
    ["a person without documents", { ...dossierBody(), pessoas: [personBody({ documentos: null })] }],
    ["a person without roles", { ...dossierBody(), pessoas: [personBody({ roles: null })] }],
    ["documents missing", { ...dossierBody(), documentosEmpresa: undefined }],
  ])("treats %s as an error, not as an empty registration", async (_name, body) => {
    expect(parseDossier(body)).toBeNull();
    apiFetchMock.mockResolvedValue(body);
    await expect(getDossier()).rejects.toThrow();
  });
});

describe("reading the completeness", () => {
  it("reads the documented body", async () => {
    apiFetchMock.mockResolvedValue(completenessBody({ brl: [missing("empresa")] }));
    const result = await getDossierCompleteness();
    expect(apiFetchMock).toHaveBeenCalledWith("/v1/onboarding/dossier/completeness");
    expect(result.rails.brl.completo).toBe(false);
    expect(result.rails.brl.faltando.map((item) => item.etapa)).toEqual(["empresa"]);
  });

  const full = completenessBody();
  it.each([
    ["null", null],
    ["no rails", { avisos: [] }],
    ["a rail missing", { ...full, rails: { ...full.rails, intl: undefined } }],
    ["no notices", { rails: full.rails }],
    ["an unknown step", completenessBody({ eur: [missing("outra")] })],
    [
      "an incomplete rail with nothing missing",
      { ...full, rails: { ...full.rails, brl: { completo: false, faltando: [] } } },
    ],
    [
      "a complete rail with something missing",
      { ...full, rails: { ...full.rails, brl: { completo: true, faltando: [missing("empresa")] } } },
    ],
  ])("treats %s as an error", async (_name, body) => {
    expect(parseCompleteness(body)).toBeNull();
    apiFetchMock.mockResolvedValue(body);
    await expect(getDossierCompleteness()).rejects.toThrow();
  });
});

describe("feature_disabled", () => {
  it("is only the 404 that carries the code", () => {
    expect(isDossierDisabled(new ApiError(404, "x", "feature_disabled"))).toBe(true);
    expect(isDossierDisabled(new ApiError(404, "x"))).toBe(false);
    expect(isDossierDisabled(new ApiError(500, "x", "feature_disabled"))).toBe(false);
    expect(isDossierDisabled(new Error("feature_disabled"))).toBe(false);
  });
});

describe("saving", () => {
  it("sends the address flat, only what changed, and null for what was cleared", async () => {
    apiFetchMock.mockResolvedValue({ ...dossierBody(), lockedFields: [] });
    await saveCompany({ addressCity: "Rio Branco", website: null, companyEmail: "  " });
    expect(request()).toEqual({
      path: "/v1/onboarding/dossier/company",
      method: "PUT",
      body: { addressCity: "Rio Branco", website: null, companyEmail: null },
    });
  });

  it("answers with the flat fields the API stored", async () => {
    apiFetchMock.mockResolvedValue({
      ...dossierBody({ empresa: { endereco: { city: "Rio Branco" } } }),
      lockedFields: [],
    });
    expect(await saveCompany({ addressCity: "Rio Branco" })).toMatchObject({
      addressCity: "Rio Branco",
    });
  });

  it("is not saved when the API reports the field as locked", async () => {
    apiFetchMock.mockResolvedValue({ ...dossierBody(), lockedFields: ["cnpj"] });
    await expect(saveCompany({ cnpj: "1" })).rejects.toThrow();
  });

  it("is not saved when the answer cannot be read", async () => {
    apiFetchMock.mockResolvedValue(dossierBody());
    await expect(saveCompany({ cnae: "1" })).rejects.toThrow();
    apiFetchMock.mockResolvedValue({});
    await expect(saveDeclarations({ openingReason: "x" })).rejects.toThrow();
  });

  it("sends the declarations, with amounts as numbers", async () => {
    apiFetchMock.mockResolvedValue(dossierBody());
    await saveDeclarations({
      annualRevenueUsd: "2400000.50",
      estimatedMonthlyVolumeUsd: "180000",
      bearerShares: false,
      accountPurposes: [],
      licenseType: null,
    });
    expect(request().path).toBe("/v1/onboarding/dossier/declarations");
    expect(request().body).toEqual({
      annualRevenueUsd: 2400000.5,
      estimatedMonthlyVolumeUsd: 180000,
      bearerShares: false,
      accountPurposes: [],
      licenseType: null,
    });
  });
});

describe("people", () => {
  const PEOPLE = "/v1/onboarding/dossier/people";

  it("reads each person with the address flat, civil dates and the documents", () => {
    const body = {
      ...dossierBody(),
      pessoas: [
        personBody({
          dateOfBirth: "1984-07-22T00:00:00.000Z",
          roles: ["SOCIO"],
          ownershipPercent: "33.33",
          endereco: { city: "Rio Branco" },
          acceptsTerms: true,
          documentos: [
            documentBody("COMPROVANTE_ENDERECO_PESSOA", { issuedAt: "2026-12-02T00:00:00.000Z" }),
          ],
        }),
      ],
    };
    const [person] = parseDossier(body)!.pessoas;
    expect(person).toMatchObject({
      id: "p1",
      acceptsTerms: true,
      documents: [{ type: "COMPROVANTE_ENDERECO_PESSOA", issuedAt: "2026-12-02" }],
      fields: {
        fullName: "Ana Ribeiro",
        dateOfBirth: "1984-07-22",
        ownershipPercent: "33.33",
        addressCity: "Rio Branco",
        addressCountry: null,
      },
    });
  });

  it("creates with the ownership as a number and answers with the id", async () => {
    apiFetchMock.mockResolvedValue({ id: "p9" });
    expect(await createPerson({ fullName: "Ana", ownershipPercent: "33.33", email: " " })).toBe("p9");
    expect(request()).toEqual({
      path: PEOPLE,
      method: "POST",
      body: { fullName: "Ana", ownershipPercent: 33.33, email: null },
    });
  });

  it("is not created when the answer has no id", async () => {
    apiFetchMock.mockResolvedValue({});
    await expect(createPerson({ fullName: "Ana" })).rejects.toThrow();
  });

  it("changes only what is given, and null clears", async () => {
    apiFetchMock.mockResolvedValue({ id: "p1" });
    await updatePerson("p1", { phone: null, ownershipPercent: null });
    expect(request()).toEqual({
      path: `${PEOPLE}/p1`,
      method: "PATCH",
      body: { phone: null, ownershipPercent: null },
    });
  });

  it("sends a file as multipart, with the person and the date in the query and nothing else", async () => {
    apiFetchMock.mockResolvedValue({
      documentId: "d1",
      type: "COMPROVANTE_ENDERECO_PESSOA",
      personId: "p1",
      issuedAt: "2026-12-02T00:00:00.000Z",
    });
    const file = new File(["x"], "SEGREDO.pdf", { type: "application/pdf" });
    expect(
      await uploadPersonDocument("COMPROVANTE_ENDERECO_PESSOA", "p1", file, "2026-12-02"),
    ).toEqual({ id: "d1", type: "COMPROVANTE_ENDERECO_PESSOA", issuedAt: "2026-12-02" });
    const [path, init] = apiFetchMock.mock.calls[0]!;
    expect(path).toBe(
      "/v1/onboarding/dossier/documents/COMPROVANTE_ENDERECO_PESSOA?personId=p1&issuedAt=2026-12-02",
    );
    expect(init.method).toBe("POST");
    expect([...(init.body as FormData).keys()]).toEqual(["file"]);
    expect(((init.body as FormData).get("file") as File).size).toBe(1);
    expect(init.headers).toBeUndefined();
  });

  it("knows whose each missing item and each notice is", () => {
    const body = parseCompleteness({
      ...completenessBody({ brl: [missing("documentos", "pessoa_cnh_frente", "p1")] }),
      avisos: [{ chave: "vinculo_eua", mensagem: "x", pessoaId: "p1" }],
    })!;
    expect(body.rails.brl.faltando[0]).toMatchObject({ pessoaId: "p1" });
    expect(missingOfPerson(body, "p1")).toEqual(["Item"]);
    expect(missingOfPerson(body, "p2")).toEqual([]);
  });

  it("counts the documents of a person in the people step, where they are sent", () => {
    const body = parseCompleteness(
      completenessBody({ brl: [missing("documentos", "pessoa_cnh_frente", "p1")] }),
    )!;
    expect([...completedSteps(body)]).toEqual(["empresa", "atividade", "documentos"]);
    expect(missingLabels(body, "socios")).toEqual(["Item"]);
    expect(missingLabels(body, "documentos")).toEqual([]);
  });
});

describe("dossier_locked", () => {
  const LOCKED = new ApiError(409, "x", "dossier_locked");
  const file = new File(["x"], "a.pdf");
  it.each<[string, () => Promise<unknown>]>([
    ["the company", () => saveCompany({ razaoSocial: "Nova" })],
    ["the declarations", () => saveDeclarations({ openingReason: "x" })],
    ["a new person", () => createPerson({ fullName: "Ana" })],
    ["a person", () => updatePerson("p1", { fullName: "Ana" })],
    ["who accepts the terms", () => setTermsPerson("p1")],
    ["a removal", () => deletePerson("p1")],
    ["a file of the company", () => uploadCompanyDocument("CARTAO_CNPJ", file, {})],
    ["a file of a person", () => uploadPersonDocument("CNH_FRENTE", "p1", file, null)],
  ])("is told when saving %s, and is still an error", async (_name, save) => {
    const told = vi.fn();
    const stop = onDossierLocked(told);
    apiFetchMock.mockRejectedValue(LOCKED);
    await expect(save()).rejects.toBe(LOCKED);
    expect(told).toHaveBeenCalledTimes(1);
    apiFetchMock.mockRejectedValue(new ApiError(409, "x", "outro"));
    await expect(save()).rejects.toThrow();
    expect(told).toHaveBeenCalledTimes(1);
    stop();
    apiFetchMock.mockRejectedValue(LOCKED);
    await expect(save()).rejects.toBe(LOCKED);
    expect(told).toHaveBeenCalledTimes(1);
  });

  it("waits for every write on its way", async () => {
    const finish: Array<() => void> = [];
    apiFetchMock.mockImplementation(
      () => new Promise<void>((_resolve, reject) => finish.push(() => reject(LOCKED))),
    );
    const settled = vi.fn();
    void deletePerson("p1").catch(() => {});
    void setTermsPerson("p2").catch(() => {});
    void writesSettled().then(settled);
    finish[0]!();
    await new Promise((resolve) => setTimeout(resolve));
    expect(settled).not.toHaveBeenCalled();
    finish[1]!();
    await new Promise((resolve) => setTimeout(resolve));
    expect(settled).toHaveBeenCalledTimes(1);
  });
});

describe("what is missing to send", () => {
  const read = (over: Parameters<typeof completenessBody>[0]) =>
    missingToSend(parseCompleteness(completenessBody(over))!);

  it("tells each item once, with its step and the currencies that need it", () => {
    const doc = missing("documentos", "doc_receita");
    expect(
      read({ usd: [doc, missing("pessoas", "cpf", "p1")], eur: [doc], intl: [missing("pessoas", "cpf", "p2")] }),
    ).toEqual([
      { ...doc, step: "documentos", rails: ["usd", "eur"] },
      { ...missing("pessoas", "cpf", "p1"), step: "socios", rails: ["usd"] },
      { ...missing("pessoas", "cpf", "p2"), step: "socios", rails: ["intl"] },
    ]);
  });

  it("counts what reais miss for the currencies that depend on them", () => {
    const first = missing("empresa", "pre_requisito_nivel1");
    expect(read({ brl: [missing("empresa", "cnpj")], usd: [first], intl: [first] })).toEqual([
      { ...missing("empresa", "cnpj"), step: "empresa", rails: ["brl", "usd", "intl"] },
    ]);
  });

  it("is nothing with everything complete", () => expect(read({})).toEqual([]));
});

describe("steps", () => {
  const parse = (body: unknown) => parseCompleteness(body)!;

  it("falls back to the start for an unknown step", () => {
    expect(parseStep("socios")).toBe("socios");
    for (const value of [undefined, "", "outra", "toString", ["socios", "empresa"]]) {
      expect(parseStep(value)).toBe("inicio");
    }
  });

  it("completes a step only when no rail misses anything from it", () => {
    const body = parse(
      completenessBody({ brl: [missing("pessoas")], intl: [missing("declaracoes")] }),
    );
    expect([...completedSteps(body)]).toEqual(["empresa", "documentos"]);
    expect(firstIncompleteStep(body)).toBe("atividade");
  });

  it("ignores pre_requisito_nivel1", () => {
    const pre = missing("empresa", "pre_requisito_nivel1");
    const body = parse(
      completenessBody({ brl: [missing("documentos")], usd: [pre], eur: [pre], intl: [pre] }),
    );
    expect(completedSteps(body).has("empresa")).toBe(true);
    expect(firstIncompleteStep(body)).toBe("documentos");
  });

  it("completes nothing without a valid reading", () => {
    expect(completedSteps(null).size).toBe(0);
  });

  it("never completes the review, which is where a full registration resumes", () => {
    const body = parse(completenessBody());
    expect(completedSteps(body).size).toBe(4);
    expect(firstIncompleteStep(body)).toBe("revisao");
  });

  it("counts the four steps the API reports on, without the review", () => {
    expect(FILLED_STEPS_TOTAL).toBe(4);
  });

  it("sees no saved data in empty values", () => {
    for (const body of [
      dossierBody(),
      dossierBody({ empresa: { razaoSocial: "", website: "  ", endereco: { city: "" } } }),
      dossierBody({ declaracoes: { fundSources: [], openingReason: "", tokenSaleInfo: {} } }),
    ]) {
      expect(hasSavedData(parseDossier(body)!)).toBe(false);
    }
  });

  it("sees saved data in any filled field, person or document", () => {
    for (const body of [
      dossierBody({ empresa: { razaoSocial: "Nova" } }),
      dossierBody({ empresa: { cnpj: "12345678000190" } }),
      dossierBody({ empresa: { cnae: "4669999" } }),
      dossierBody({ empresa: { dataConstituicao: "2019-03-08" } }),
      dossierBody({ empresa: { employeeCount: 0 } }),
      dossierBody({ empresa: { addressIsVirtual: false } }),
      dossierBody({ empresa: { endereco: { city: "Rio Branco" } } }),
      dossierBody({ declaracoes: { fundSources: ["X"] } }),
      { ...dossierBody(), pessoas: [personBody()] },
      { ...dossierBody(), documentosEmpresa: [{ id: "d1", type: "CNPJ" }] },
    ]) {
      expect(hasSavedData(parseDossier(body)!)).toBe(true);
    }
  });
});
