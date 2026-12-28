import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client-api";
import { submissionBody, termsBody } from "./dossier.fixtures";

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

import {
  acceptAveniaTerms,
  getAveniaTerms,
  getSubmission,
  isLocked,
  missingOfError,
  prepareAccount,
  sendSubmission,
  SITUATIONS,
} from "./submission";

const BASE = "/v1/onboarding/dossier";
const MALFORMED = { name: "DossierResponseError" };
const without = (body: object, key: string) =>
  Object.fromEntries(Object.entries(body).filter(([name]) => name !== key));

beforeEach(() => vi.clearAllMocks());

describe("situation", () => {
  it.each(SITUATIONS)("reads %s", async (situacao) => {
    const body = submissionBody(situacao);
    apiFetchMock.mockResolvedValue(body);
    expect(await getSubmission()).toEqual(body);
    expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/submission`);
  });

  it.each([
    null,
    [],
    submissionBody("outra"),
    submissionBody("em_analise", { mensagem: 3 }),
    submissionBody("em_analise", { atualizadoEm: "ontem" }),
    submissionBody("em_analise", { podeReenviar: "sim" }),
    ...["situacao", "mensagem", "atualizadoEm", "podeReenviar"].map((key) =>
      without(submissionBody("em_analise"), key),
    ),
  ])("refuses the body %j", async (body) => {
    apiFetchMock.mockResolvedValue(body);
    await expect(getSubmission()).rejects.toMatchObject(MALFORMED);
  });

  it("holds the registration in four situations", () => {
    expect(SITUATIONS.filter((situacao) => isLocked({ situacao }))).toEqual([
      "enviando",
      "em_analise",
      "precisa_suporte",
      "aprovado",
    ]);
  });

  it.each([
    [false, `${BASE}/submission`],
    [true, `${BASE}/submission/resend`],
  ])("sends the declaration and the version (again: %s)", async (again, path) => {
    apiFetchMock.mockResolvedValue(submissionBody("enviando"));
    expect((await sendSubmission("2026-12", { again })).situacao).toBe("enviando");
    const [url, init] = apiFetchMock.mock.calls[0]!;
    expect(url).toBe(path);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ declaracao: true, termosVersao: "2026-12" });
    apiFetchMock.mockResolvedValue({ ok: true });
    await expect(sendSubmission("2026-12", { again })).rejects.toMatchObject(MALFORMED);
  });
});

describe("account", () => {
  it("is ready only when the API says so", async () => {
    apiFetchMock.mockResolvedValue({ pronto: true });
    await prepareAccount();
    expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/account`, { method: "POST" });
    for (const body of [{ pronto: false }, {}, null]) {
      apiFetchMock.mockResolvedValue(body);
      await expect(prepareAccount()).rejects.toMatchObject(MALFORMED);
    }
  });
});

describe("terms of Avenia", () => {
  it("puts the documents in order", async () => {
    apiFetchMock.mockResolvedValue(termsBody());
    const terms = await getAveniaTerms();
    expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/terms`);
    expect(terms.documentos.map(({ nome }) => nome)).toEqual(["Termos de uso", "Privacidade"]);
    expect(terms).toMatchObject({ obrigatorio: true, versao: 1, aceito: false, aceitoEm: null });
  });

  it("reads the body exactly as the API sends it", async () => {
    apiFetchMock.mockResolvedValue(
      JSON.parse(
        '{"obrigatorio":true,"versao":3,"aceito":false,"aceitoEm":null,"documentos":[{"ordem":1,"nome":"Termos de Uso","url":"https://example.com/termos.pdf"}]}',
      ),
    );
    expect(await getAveniaTerms()).toEqual({
      obrigatorio: true,
      versao: 3,
      aceito: false,
      aceitoEm: null,
      documentos: [{ ordem: 1, nome: "Termos de Uso", url: "https://example.com/termos.pdf" }],
    });
  });

  it("takes terms that are not needed, without documents", async () => {
    apiFetchMock.mockResolvedValue(termsBody({ obrigatorio: false, documentos: [] }));
    expect(await getAveniaTerms()).toMatchObject({ obrigatorio: false, versao: 1 });
  });

  it("keeps when they were accepted", async () => {
    const aceitoEm = "2026-12-20T01:30:00.000Z";
    apiFetchMock.mockResolvedValue(termsBody({ aceito: true, aceitoEm }));
    expect(await getAveniaTerms()).toMatchObject({ aceito: true, aceitoEm });
  });

  it.each([null, undefined, "", "ontem", "20/12/2026", "2026-13-45T00:00:00Z", 1766194200000, {}])(
    "takes accepted terms with the date %j as having none",
    async (aceitoEm) => {
      apiFetchMock.mockResolvedValue(termsBody({ aceito: true, aceitoEm }));
      expect(await getAveniaTerms()).toMatchObject({ aceito: true, aceitoEm: null });
    },
  );

  const doc = { ordem: 1, nome: "Termos", url: "https://exemplo.invalid/a" };
  it.each([
    null,
    termsBody({ obrigatorio: "sim" }),
    termsBody({ aceito: null }),
    // The version is a whole number from 1, also when nothing has to be accepted.
    ...[null, "3", "v1", 0, -1, 1.5].map((versao) => termsBody({ versao })),
    without(termsBody(), "versao"),
    termsBody({ obrigatorio: false, versao: null, documentos: [] }),
    // Nothing to be read before accepting.
    termsBody({ documentos: [] }),
    termsBody({ documentos: [{ ...doc, nome: " " }] }),
    termsBody({ documentos: [{ ...doc, ordem: "1" }] }),
    termsBody({ documentos: [{ ...doc, url: "http://exemplo.invalid" }] }),
    termsBody({ documentos: [{ ...doc, url: "javascript:alert(1)" }] }),
  ])("refuses the body %j", async (body) => {
    apiFetchMock.mockResolvedValue(body);
    await expect(getAveniaTerms()).rejects.toMatchObject(MALFORMED);
  });

  it("accepts the version shown", async () => {
    apiFetchMock.mockResolvedValue(undefined);
    await acceptAveniaTerms(3);
    const [url, init] = apiFetchMock.mock.calls[0]!;
    expect(url).toBe(`${BASE}/terms/accept`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ versao: 3, aceito: true });
  });
});

describe("what is missing, out of an error", () => {
  const error = (body: unknown) => new ApiError(409, "x", "dossier_incomplete", body);

  it("reads the items", () => {
    const faltando = [
      { chave: "cnpj", rotulo: "CNPJ", etapa: "empresa" },
      { chave: "cpf", rotulo: "CPF", etapa: "pessoas", pessoaId: "p1" },
    ];
    expect(missingOfError(error({ faltando }))).toEqual(faltando);
  });

  it.each([null, {}, { faltando: "cnpj" }, { faltando: [{ chave: "cnpj" }] }])(
    "has none in %j",
    (body) => expect(missingOfError(error(body))).toEqual([]),
  );
});
