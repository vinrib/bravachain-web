// @vitest-environment jsdom
import { StrictMode } from "react";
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
} from "@/lib/onboarding/dossier.fixtures";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

import { CompanyRegistration } from "./company-registration";
import { COMPANY_FILE_MAX_BYTES } from "@/lib/onboarding/files";
import type { RegistrationStep } from "@/lib/onboarding/registration-steps";

type Body = Record<string, unknown>;

const VERIFICATION = "/configuracoes/verificacao";
const DOSSIER = "/v1/onboarding/dossier";
const RAW = "PrismaClientKnownRequestError 12345678909 SEGREDO";
const LOST = new TypeError("Failed to fetch");
const TOO_LARGE = "Arquivo grande demais para envio. Tente um arquivo menor.";
const FAILED = "Não foi possível enviar o arquivo.";

interface Upload {
  type: string;
  query: Record<string, string>;
  file: File;
}

/** What the API has stored; the uploads change it, as the real ones do. */
let documents: Body[];
let people: Body[];
let empresa: Body;
let declaracoes: Body;
let uploads: Upload[];
/** Runs before a file is stored: throw to refuse it, or wait. */
let before: (upload: Upload) => unknown;
/** Runs after a file is stored: throw to lose the answer. */
let after: (upload: Upload) => unknown;
/** Runs before the dossier is read. */
let reading: () => unknown;
let completeness: () => unknown;
let avisos: Body[];
/** Items the API still lists, whatever the files. */
let listed: Set<string>;
let lastId: number;

const has = (type: string) => documents.some((doc) => doc.type === type);
/** What the API asks of the company, by the presence of the files only. */
const REQUIRED: Array<[rail: "brl" | "usd" | "intl", chave: string, given: () => boolean]> = [
  ["brl", "doc_cartao_cnpj", () => has("CARTAO_CNPJ")],
  [
    "brl",
    "prova_quadro_societario",
    () =>
      has("CONTRATO_SOCIAL") ||
      (has("CERTIDAO_JUNTA") && has("ALTERACAO_CONTRATUAL")) ||
      has("FICHA_CADASTRAL_JUNTA"),
  ],
  [
    "brl",
    "cadeia_societaria",
    () =>
      !people.some((person) => person.ownershipIsIndirect) ||
      has("ATOS_HOLDINGS") ||
      has("ORGANOGRAMA_ASSINADO"),
  ],
  ["usd", "doc_comprovante_endereco_empresa", () => has("COMPROVANTE_ENDERECO_EMPRESA")],
  [
    "usd",
    "doc_comprovante_endereco_operacional",
    () => empresa.addressIsVirtual !== true || has("COMPROVANTE_ENDERECO_OPERACIONAL"),
  ],
  ["usd", "doc_comprovante_capacidade_financeira", () => has("COMPROVANTE_CAPACIDADE_FINANCEIRA")],
  ["usd", "doc_comprovante_receita", () => has("COMPROVANTE_RECEITA")],
  ["intl", "doc_organograma_assinado", () => has("ORGANOGRAMA_ASSINADO")],
];

function readCompleteness(personal: ReturnType<typeof missing>[] = []) {
  const rail = (name: string) =>
    REQUIRED.filter(([of, chave, given]) => of === name && (listed.has(chave) || !given())).map(
      ([, chave]) => ({ ...missing("documentos", chave), rotulo: `rotulo ${chave}` }),
    );
  return {
    ...completenessBody({ brl: [...rail("brl"), ...personal], usd: rail("usd"), intl: rail("intl") }),
    avisos,
  };
}

const settle = () => act(() => vi.advanceTimersByTimeAsync(1000));
const text = () => document.body.textContent ?? "";
const reads = () => apiFetchMock.mock.calls.filter(([url]) => url === DOSSIER).length;

const LOCALES = { pt, en, es };
const page = (step: RegistrationStep, locale: keyof typeof LOCALES = "pt") => (
  <NextIntlClientProvider locale={locale} messages={LOCALES[locale]}>
    <CompanyRegistration step={step} />
  </NextIntlClientProvider>
);

async function show(
  stored: Body[] = [],
  { step = "documentos" as RegistrationStep, strict = false, locale = "pt" as keyof typeof LOCALES } = {},
) {
  documents = stored;
  const view = render(page(step, locale), { wrapper: strict ? StrictMode : undefined });
  await settle();
  return {
    ...view,
    go: async (next: RegistrationStep) => {
      view.rerender(page(next, locale));
      await settle();
    },
  };
}

/** A stored file of the company; the date is a civil one. */
const doc = (type: string, date?: string) =>
  documentBody(type, {
    personId: null,
    [type === "COMPROVANTE_CAPACIDADE_FINANCEIRA" ? "referenceDate" : "issuedAt"]: date
      ? `${date}T00:00:00.000Z`
      : null,
  });

const CNPJ = "Cartão CNPJ";
const QUADRO = "Quadro societário";
const ADDRESS = "Comprovante de endereço da empresa";
const OPERATING = "Comprovante do endereço onde a empresa opera";
const BALANCE = "Balanço, balancete ou DRE";
const REVENUE = "Comprovante de receita";
const CHART = "Organograma societário assinado por um diretor";
const ACTS = "Atos das empresas sócias";
const AGREEMENT = "Acordo de sócios";
const ARTICLES = "Contrato social consolidado";
const PAIR = "Certidão da Junta com a alteração contratual";
const RECORD = "Ficha cadastral da Junta";

const card = (name: string) => screen.getByRole("article", { name });
const cards = () => screen.getAllByRole("article").map((item) => item.getAttribute("aria-label"));
const inside = (name: string) => within(card(name));
const seen = (name: string) => card(name).textContent ?? "";
const inputs = (name: string) => [...card(name).querySelectorAll<HTMLInputElement>('input[type="file"]')];
const slot = (type: string) =>
  document.querySelector<HTMLElement>(`[data-slot-type="${type}"]`)?.textContent ?? "";
const dateOf = (name: string) =>
  inside(name).getByLabelText(/^Data de/, { selector: "input" }) as HTMLInputElement;
const typeDate = (name: string, value: string) =>
  fireEvent.change(dateOf(name), { target: { value } });
const choosePath = (option: string) => fireEvent.click(inside(QUADRO).getByLabelText(option));

function pdf(name = "SEGREDO.pdf", size = 10, mime = "application/pdf") {
  const file = new File(["x"], name, { type: mime });
  Object.defineProperty(file, "size", { value: size });
  return file;
}
function send(type: string, file = pdf()) {
  const input = document.querySelector<HTMLInputElement>(`[data-slot-type="${type}"] input[type="file"]`);
  fireEvent.change(input!, { target: { files: [file] } });
}

/** Leaves the uploads waiting, each until it is let go. */
function holdUploads() {
  const gates: Array<() => void> = [];
  before = () => new Promise<void>((resolve) => gates.push(resolve));
  return async (index: number) => {
    gates[index]!();
    await settle();
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-27T15:00:00Z") });
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  documents = [];
  people = [];
  empresa = {};
  declaracoes = {};
  uploads = [];
  avisos = [];
  listed = new Set();
  lastId = 0;
  before = () => {};
  after = () => {};
  reading = () => {};
  completeness = () => readCompleteness();
  apiFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === "/kyc/status") return { localKycStatus: "APPROVED", accountType: "COMPANY" };
    if (url === "/v1/onboarding/status") {
      return {
        kybStatus: "PENDING",
        kybSubmittedAt: null,
        kybApprovedAt: null,
        kybRejectedReason: null,
        documents: [],
        missingDocuments: [],
      };
    }
    if (url === `${DOSSIER}/submission`) return submissionBody();
    if (url === `${DOSSIER}/completeness`) return structuredClone(await completeness());
    if (init?.method === "POST") {
      const [path = "", query] = url.split("?");
      const upload: Upload = {
        type: path.split("/").at(-1)!,
        query: Object.fromEntries(new URLSearchParams(query)),
        file: (init.body as FormData).get("file") as File,
      };
      uploads.push(upload);
      const { signal } = init;
      const aborted = new Promise<never>((_resolve, reject) =>
        signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError"))),
      );
      await Promise.race([before(upload), aborted]);
      const stored = documentBody(upload.type, {
        id: `new${++lastId}`,
        personId: null,
        issuedAt: upload.query.issuedAt ? `${upload.query.issuedAt}T00:00:00.000Z` : null,
        referenceDate: upload.query.referenceDate
          ? `${upload.query.referenceDate}T00:00:00.000Z`
          : null,
        sizeBytes: 10,
      });
      documents = [...documents.filter((item) => item.type !== upload.type), stored];
      await after(upload);
      const { id, ...rest } = stored;
      return { ...rest, documentId: id };
    }
    await reading();
    return structuredClone({
      ...dossierBody({ empresa, declaracoes }),
      pessoas: people,
      documentosEmpresa: documents,
    });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("cards", () => {
  it("shows one for each document, with the currencies it serves", async () => {
    await show();
    expect(cards()).toEqual([CNPJ, QUADRO, ADDRESS, BALANCE, REVENUE, CHART]);
    expect(seen(CNPJ)).toContain("Usado para todas as moedas");
    expect(seen(QUADRO)).toContain("Usado para todas as moedas");
    expect(seen(ADDRESS)).toContain("Usado para dólar, euro e pagamentos internacionais");
    expect(seen(BALANCE)).toContain("Usado para dólar e euro");
    expect(seen(REVENUE)).toContain("Usado para dólar e euro");
    expect(seen(CHART)).toContain("Usado para pagamentos internacionais");
    expect(seen(CNPJ)).toContain("Só PDF, até 20 MB.");
    expect(text()).toContain("0 de 6 prontos");
    expect(text()).not.toContain("Esta etapa ainda não está disponível.");
  });

  it("asks for the operating address only with a virtual address", async () => {
    empresa = { addressIsVirtual: false };
    await show();
    expect(cards()).not.toContain(OPERATING);
    cleanup();
    empresa = { addressIsVirtual: true };
    await show();
    expect(seen(OPERATING)).toContain("aparece porque o endereço é virtual");
  });

  it("asks for the acts only when someone owns through another company", async () => {
    people = [personBody({ roles: ["SOCIO"] })];
    await show();
    expect(cards()).not.toContain(ACTS);
    cleanup();
    people = [personBody({ roles: ["SOCIO"], ownershipIsIndirect: true })];
    await show();
    expect(seen(ACTS)).toContain("aparece porque há participação por outra empresa");
  });

  it("says when the chart already covers the acts", async () => {
    people = [personBody({ roles: ["SOCIO"], ownershipIsIndirect: true })];
    await show([doc("ORGANOGRAMA_ASSINADO", "2026-12-01")]);
    expect(seen(ACTS)).toContain("O organograma enviado já atende a este item.");
    expect(seen(ACTS)).not.toContain("Pronto");
    expect(text()).toContain("2 de 7 prontos");
  });

  it("offers the partners' agreement only with third parties, and never as missing", async () => {
    await show();
    expect(cards()).not.toContain(AGREEMENT);
    cleanup();
    declaracoes = { actsForThirdParties: true };
    await show();
    expect(seen(AGREEMENT)).toContain("Opcional: envie se a empresa tiver.");
    expect(text()).toContain("0 de 6 prontos");
    expect(screen.getByRole("note").textContent).not.toMatch(/acordo/i);
    send("ACORDO_SOCIOS");
    await settle();
    expect(seen(AGREEMENT)).toContain("Pronto");
    expect(text()).toContain("0 de 6 prontos");
  });

  it("lets go on with everything missing, and lists it in the words of the API", async () => {
    await show();
    const note = screen.getByRole("note").textContent;
    expect(note).toContain("Falta em Documentos:");
    expect(note).toContain("rotulo doc_cartao_cnpj");
    const next = screen.getByRole("button", { name: "Continuar" }) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    await settle();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`${VERIFICATION}/empresa?etapa=revisao`);
  });

  it("names whoever misses a document, with a shortcut to the people", async () => {
    people = [personBody(), personBody({ id: "p2", fullName: "Carlos Mendes" })];
    completeness = () =>
      readCompleteness([
        { ...missing("documentos", "pessoa_cnh_frente", "p2"), rotulo: "CNH (frente)" },
        { ...missing("pessoas", "pessoa_cpf", "p2"), rotulo: "CPF" },
      ]);
    await show();
    const item = screen.getByText(/Carlos Mendes/).textContent;
    expect(item).toContain("CNH (frente)");
    expect(item).not.toContain("CPF");
    expect(text().split("CNH (frente)")).toHaveLength(2);
    expect(text()).not.toContain("Ana Ribeiro");
    fireEvent.click(screen.getByRole("button", { name: "Ir para Sócios" }));
    await settle();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`${VERIFICATION}/empresa?etapa=socios`);
  });
});

describe("sending", () => {
  it("sends the file without a person, and is ready once the API stops asking", async () => {
    await show();
    let finish: () => void = () => {};
    completeness = () => new Promise((resolve) => (finish = () => resolve(readCompleteness())));
    send("CARTAO_CNPJ");
    await settle();
    expect(uploads).toMatchObject([{ type: "CARTAO_CNPJ", query: {} }]);
    expect(seen(CNPJ)).toContain("Arquivo enviado");
    expect(seen(CNPJ)).not.toContain("Pronto");
    finish();
    await settle();
    expect(seen(CNPJ)).toContain("Pronto");
    expect(seen(CNPJ)).toContain("Trocar arquivo");
    expect(text()).toContain("1 de 6 prontos");
  });

  it.each([
    [ADDRESS, "COMPROVANTE_ENDERECO_EMPRESA", "issuedAt"],
    [OPERATING, "COMPROVANTE_ENDERECO_OPERACIONAL", "issuedAt"],
    [BALANCE, "COMPROVANTE_CAPACIDADE_FINANCEIRA", "referenceDate"],
    [REVENUE, "COMPROVANTE_RECEITA", "issuedAt"],
    [CHART, "ORGANOGRAMA_ASSINADO", "issuedAt"],
  ])("%s goes only with its date", async (name, type, key) => {
    empresa = { addressIsVirtual: true };
    await show();
    send(type);
    await settle();
    expect(uploads).toEqual([]);
    expect(dateOf(name).getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(dateOf(name));
    typeDate(name, "28122026");
    send(type);
    await settle();
    expect(uploads).toEqual([]);
    typeDate(name, "15122026");
    send(type);
    await settle();
    expect(uploads).toMatchObject([{ type, query: { [key]: "2026-12-15" } }]);
    expect(Object.keys(uploads[0]!.query)).toEqual([key]);
    expect(seen(name)).toContain("Pronto");
  });

  it("refuses here what is over the limit or of another kind", async () => {
    expect(COMPANY_FILE_MAX_BYTES).toBe(20_000_000);
    await show();
    send("CARTAO_CNPJ", pdf("a.pdf", COMPANY_FILE_MAX_BYTES + 1));
    await settle();
    expect(seen(CNPJ)).toContain(TOO_LARGE);
    send("CARTAO_CNPJ", pdf("a.txt", 10, "text/plain"));
    await settle();
    expect(seen(CNPJ)).toContain("Envie um arquivo PDF. Outros formatos não são aceitos.");
    expect(uploads).toEqual([]);
    send("CARTAO_CNPJ", pdf("a.pdf", COMPANY_FILE_MAX_BYTES));
    await settle();
    expect(uploads).toHaveLength(1);
  });

  it.each([
    ["pt", "Só PDF, até 20 MB.", "Envie um arquivo PDF. Outros formatos não são aceitos."],
    ["en", "PDF only, up to 20 MB.", "Send a PDF file. Other formats are not accepted."],
    ["es", "Solo PDF, hasta 20 MB.", "Envía un archivo PDF. No se aceptan otros formatos."],
  ] as const)("asks for a PDF alone and refuses an image (%s)", async (locale, hint, error) => {
    await show([], { locale });
    const input = document.querySelector<HTMLInputElement>(
      '[data-slot-type="CARTAO_CNPJ"] input[type="file"]',
    )!;
    expect(input.accept).toBe("application/pdf");
    expect(slot("CARTAO_CNPJ")).toContain(hint);
    send("CARTAO_CNPJ", pdf("a.png", 10, "image/png"));
    await settle();
    expect(slot("CARTAO_CNPJ")).toContain(error);
    expect(uploads).toEqual([]);
  });

  it("tells a 413 of the server, and that the file sent before is kept", async () => {
    await show([doc("CARTAO_CNPJ")]);
    before = () => {
      throw new ApiError(413, RAW);
    };
    send("CARTAO_CNPJ");
    await settle();
    expect(inside(CNPJ).getByText(TOO_LARGE)).toBeTruthy();
    expect(seen(CNPJ)).toContain("O arquivo enviado antes continua no cadastro.");
    expect(inside(CNPJ).queryByRole("button", { name: /Tentar de novo/ })).toBeNull();
    expect(text()).not.toContain("Prisma");
  });
});

describe("ownership card", () => {
  it("is ready with the articles alone", async () => {
    await show();
    expect(seen(QUADRO)).toContain("Basta um destes");
    choosePath(ARTICLES);
    expect(inputs(QUADRO)).toHaveLength(1);
    send("CONTRATO_SOCIAL");
    await settle();
    expect(uploads).toMatchObject([{ type: "CONTRATO_SOCIAL", query: {} }]);
    expect(seen(QUADRO)).toContain("Pronto");
  });

  it("needs both files in the path of the certificate", async () => {
    await show();
    choosePath(PAIR);
    expect(inputs(QUADRO)).toHaveLength(2);
    send("CERTIDAO_JUNTA");
    await settle();
    expect(uploads).toEqual([]);
    typeDate(QUADRO, "01122026");
    send("CERTIDAO_JUNTA");
    await settle();
    expect(uploads).toMatchObject([{ type: "CERTIDAO_JUNTA", query: { issuedAt: "2026-12-01" } }]);
    expect(slot("CERTIDAO_JUNTA")).toContain("Arquivo enviado");
    expect(seen(QUADRO)).toContain("O cartão fica pronto com os dois arquivos.");
    expect(seen(QUADRO)).not.toContain("Pronto");
    send("ALTERACAO_CONTRATUAL");
    await settle();
    expect(uploads[1]).toMatchObject({ type: "ALTERACAO_CONTRATUAL", query: {} });
    expect(seen(QUADRO)).toContain("Pronto · os dois arquivos enviados");
  });

  it("is ready with the record alone, which needs its date", async () => {
    await show();
    choosePath(RECORD);
    expect(inputs(QUADRO)).toHaveLength(1);
    send("FICHA_CADASTRAL_JUNTA");
    await settle();
    expect(uploads).toEqual([]);
    typeDate(QUADRO, "01122026");
    send("FICHA_CADASTRAL_JUNTA");
    await settle();
    expect(uploads).toMatchObject([
      { type: "FICHA_CADASTRAL_JUNTA", query: { issuedAt: "2026-12-01" } },
    ]);
    expect(seen(QUADRO)).toContain("Pronto");
  });

  it("opens in the path already sent, and says so when another one is looked at", async () => {
    await show([doc("FICHA_CADASTRAL_JUNTA", "2026-12-01")]);
    expect((inside(QUADRO).getByLabelText(RECORD) as HTMLInputElement).checked).toBe(true);
    choosePath(ARTICLES);
    expect(slot("CONTRATO_SOCIAL")).not.toContain("Pronto");
    expect(seen(QUADRO)).toContain(`Este item já está pronto com: ${RECORD}.`);
  });

  it("does not show an expired certificate as ready", async () => {
    // Six calendar months: the 27th of June is the last day that counts.
    await show([doc("CERTIDAO_JUNTA", "2026-06-27"), doc("ALTERACAO_CONTRATUAL")]);
    expect(seen(QUADRO)).toContain("Pronto · os dois arquivos enviados");
    cleanup();
    listed.add("prova_quadro_societario");
    await show([doc("CERTIDAO_JUNTA", "2026-06-26"), doc("ALTERACAO_CONTRATUAL")]);
    expect(slot("CERTIDAO_JUNTA")).toContain("Documento vencido. Envie um mais recente.");
    expect(seen(QUADRO)).not.toContain("Pronto");
  });
});

describe("state of a document", () => {
  const TODAY = "2026-12-27";
  const daysAgo = (days: number) =>
    new Date(Date.parse(TODAY) - days * 86_400_000).toISOString().slice(0, 10);

  it.each([
    [0, "Pronto"],
    [74, "Pronto"],
    [75, "Pronto · vence em 15 dias"],
    [89, "Pronto · vence em 1 dia"],
    [90, "Pronto"],
    [91, "Pronto · emitido há mais de 90 dias"],
    [180, "Pronto · emitido há mais de 90 dias"],
    [181, "Documento vencido. Envie um mais recente."],
  ])("issued %i days ago: %s", async (days, status) => {
    if (days > 180) listed.add("doc_comprovante_receita");
    await show([doc("COMPROVANTE_RECEITA", daysAgo(days))]);
    expect(inside(REVENUE).getByRole("status").textContent).toBe(status);
  });

  it("does not trust the answer of the API over an expired date", async () => {
    await show([doc("COMPROVANTE_RECEITA", daysAgo(181))]);
    expect(seen(REVENUE)).not.toContain("Pronto");
    expect(text()).toContain("0 de 6 prontos");
  });

  it("goes by the fiscal year in the balance sheet", async () => {
    await show([doc("COMPROVANTE_CAPACIDADE_FINANCEIRA", "2025-12-31")]);
    expect(seen(BALANCE)).toContain("Pronto");
    cleanup();
    await show([doc("COMPROVANTE_CAPACIDADE_FINANCEIRA", "2025-12-30")]);
    expect(seen(BALANCE)).toContain("Documento vencido");
    expect(seen(BALANCE)).not.toContain("Pronto");
  });

  it("is never ready while the API still lists it", async () => {
    listed.add("doc_cartao_cnpj");
    await show([doc("CARTAO_CNPJ")]);
    expect(seen(CNPJ)).not.toContain("Pronto");
    expect(seen(CNPJ)).toContain("Arquivo recebido, mas este item ainda falta no cadastro.");
  });

  it("is not called ready without a reading of the completeness", async () => {
    completeness = () => {
      throw new ApiError(500, RAW);
    };
    await show([doc("CARTAO_CNPJ")]);
    expect(seen(CNPJ)).toContain("Arquivo enviado");
    expect(text()).not.toContain("Pronto");
    expect(text()).not.toMatch(/\d de \d prontos/);
  });

  it("tells to send the file again when only the date changes", async () => {
    await show([doc("COMPROVANTE_RECEITA", "2026-12-01")]);
    expect(dateOf(REVENUE).value).toBe("01/12/2026");
    typeDate(REVENUE, "02122026");
    expect(seen(REVENUE)).toContain("Para mudar a data, envie o arquivo de novo.");
  });
});

describe("while something is on its way", () => {
  it("keeps the result across steps, in the right card", async () => {
    const view = await show();
    const release = holdUploads();
    send("CARTAO_CNPJ");
    await settle();
    expect(slot("CARTAO_CNPJ")).toContain("Enviando…");
    expect(slot("CONTRATO_SOCIAL")).not.toContain("Enviando…");
    await view.go("empresa");
    await release(0);
    await view.go("documentos");
    expect(seen(CNPJ)).toContain("Pronto");
    expect(seen(QUADRO)).not.toMatch(/Pronto|Arquivo enviado/);
    expect(uploads).toHaveLength(1);
  });

  it("keeps the failure across steps too, ready to be tried again", async () => {
    const view = await show();
    let fail: () => void = () => {};
    before = () => new Promise((_resolve, reject) => (fail = () => reject(LOST)));
    send("CARTAO_CNPJ", pdf("only.pdf"));
    await settle();
    await view.go("empresa");
    fail();
    await settle();
    await view.go("documentos");
    expect(inside(CNPJ).getByText(FAILED)).toBeTruthy();
    expect(seen(QUADRO)).not.toContain(FAILED);
    before = () => {};
    fireEvent.click(inside(CNPJ).getByRole("button", { name: /Tentar de novo/ }));
    await settle();
    expect(uploads.map(({ file }) => file.name)).toEqual(["only.pdf", "only.pdf"]);
    expect(seen(CNPJ)).toContain("Pronto");
  });

  it("shows the result to whoever left the registration and came back", async () => {
    await show();
    const release = holdUploads();
    send("CARTAO_CNPJ");
    await settle();
    cleanup();
    await show(documents);
    expect(slot("CARTAO_CNPJ")).toContain("Enviando…");
    await release(0);
    expect(seen(CNPJ)).toContain("Pronto");
    expect(seen(QUADRO)).not.toMatch(/Pronto|Enviando/);
    expect(uploads).toHaveLength(1);
  });

  it("does not miss a file stored while the screen was opening again", async () => {
    await show();
    const release = holdUploads();
    send("CARTAO_CNPJ");
    await settle();
    cleanup();
    let answer: () => void = () => {};
    const old = structuredClone({ ...dossierBody(), documentosEmpresa: [] });
    const real = apiFetchMock.getMockImplementation()!;
    apiFetchMock.mockImplementation((url: string, init?: RequestInit) =>
      url === DOSSIER ? new Promise((resolve) => (answer = () => resolve(old))) : real(url, init),
    );
    render(page("documentos"));
    await settle();
    await release(0);
    apiFetchMock.mockImplementation(real);
    answer();
    await settle();
    expect(seen(CNPJ)).toContain("Pronto");
  });

  it("warns before closing the tab, even from another screen", async () => {
    await show();
    const release = holdUploads();
    const closing = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(closing()).toBe(false);
    send("CARTAO_CNPJ");
    await settle();
    cleanup();
    expect(closing()).toBe(true);
    await release(0);
    expect(closing()).toBe(false);
  });

  it("sends the last of two choices after the first, and shows what was stored", async () => {
    await show();
    typeDate(REVENUE, "01122026");
    const release = holdUploads();
    send("COMPROVANTE_RECEITA", pdf("first.pdf"));
    await settle();
    typeDate(REVENUE, "02122026");
    send("COMPROVANTE_RECEITA", pdf("second.pdf"));
    typeDate(REVENUE, "03122026");
    send("COMPROVANTE_RECEITA", pdf("third.pdf"));
    await settle();
    expect(uploads).toHaveLength(1);
    await release(0);
    expect(slot("COMPROVANTE_RECEITA")).toContain("Enviando…");
    await release(1);
    expect(uploads.map(({ file, query }) => [file.name, query.issuedAt])).toEqual([
      ["first.pdf", "2026-12-01"],
      ["third.pdf", "2026-12-03"],
    ]);
    expect(documents).toHaveLength(1);
    expect(seen(REVENUE)).toContain("Pronto");
    expect(seen(REVENUE)).not.toContain("Para mudar a data");
  });

  it("does not tell the failure of a choice that was replaced", async () => {
    await show();
    let fail: () => void = () => {};
    before = () => new Promise((_resolve, reject) => (fail = () => reject(LOST)));
    send("CARTAO_CNPJ", pdf("first.pdf"));
    await settle();
    before = () => {};
    send("CARTAO_CNPJ", pdf("second.pdf"));
    fail();
    await settle();
    expect(uploads.map(({ file }) => file.name)).toEqual(["first.pdf", "second.pdf"]);
    expect(seen(CNPJ)).toContain("Pronto");
    expect(text()).not.toContain(FAILED);
  });

  it("sends the queued choice at once on leaving, and not under a later session", async () => {
    await show();
    before = ({ file }) => (file.name === "first.pdf" ? new Promise(() => {}) : undefined);
    send("CARTAO_CNPJ", pdf("first.pdf"));
    await settle();
    send("CARTAO_CNPJ", pdf("second.pdf"));
    expect(uploads).toHaveLength(1);
    cleanup();
    await settle();
    expect(uploads.map(({ file }) => file.name)).toEqual(["first.pdf", "second.pdf"]);
    await show(documents);
    expect(seen(CNPJ)).toContain("Pronto");
  });
});

describe("without an answer", () => {
  it("reads the dossier, and finds the file that did arrive", async () => {
    await show();
    after = () => {
      throw LOST;
    };
    const start = reads();
    send("CARTAO_CNPJ");
    await settle();
    expect(reads()).toBe(start + 1);
    expect(uploads).toHaveLength(1);
    expect(seen(CNPJ)).toContain("Pronto");
    expect(text()).not.toContain(FAILED);
  });

  it("only says it failed after reading, and sends the same file again", async () => {
    await show();
    before = () => {
      throw LOST;
    };
    let answer: () => void = () => {};
    reading = () => new Promise<void>((resolve) => (answer = resolve));
    send("CARTAO_CNPJ", pdf("only.pdf"));
    await settle();
    expect(text()).not.toContain(FAILED);
    expect(slot("CARTAO_CNPJ")).toContain("Enviando…");
    answer();
    await settle();
    expect(inside(CNPJ).getByText(FAILED)).toBeTruthy();
    expect(seen(CNPJ)).not.toMatch(/Pronto|continua no cadastro/);
    before = () => {};
    reading = () => {};
    fireEvent.click(inside(CNPJ).getByRole("button", { name: `Tentar de novo: ${CNPJ}` }));
    await settle();
    expect(uploads.map(({ file }) => file.name)).toEqual(["only.pdf", "only.pdf"]);
    expect(seen(CNPJ)).toContain("Pronto");
  });

  it("does not take the file from before for the new one", async () => {
    await show([doc("CARTAO_CNPJ")]);
    before = () => {
      throw LOST;
    };
    send("CARTAO_CNPJ");
    await settle();
    expect(inside(CNPJ).getByText(FAILED)).toBeTruthy();
    expect(seen(CNPJ)).toContain("O arquivo enviado antes continua no cadastro.");
  });

  it("says it failed when the dossier cannot be read either", async () => {
    await show();
    before = reading = () => {
      throw LOST;
    };
    send("CARTAO_CNPJ");
    await settle();
    expect(inside(CNPJ).getByText(FAILED)).toBeTruthy();
  });
});

describe("notices of the API", () => {
  const OLD = "Comprovante de faturamento emitido há 100 dias: aceito para envio.";
  const OLD_PERSON = "Comprovante de endereço do sócio emitido há 95 dias.";
  const NOBODY = "Nenhuma pessoa física com 25% ou mais de participação.";
  const EXPIRING = "Documento de identidade vence em 9 dia(s).";
  beforeEach(() => {
    people = [personBody({ roles: ["SOCIO"] })];
    avisos = [
      { chave: "soma_participacoes", mensagem: "SOMA DA API" },
      { chave: "vinculo_eua", mensagem: "EUA DA API", pessoaId: "p1" },
      { chave: "sem_socio_25_porcento", mensagem: NOBODY },
      { chave: "documento_identidade_vencendo", mensagem: EXPIRING, pessoaId: "p1" },
      { chave: "documento_antigo", mensagem: OLD },
      { chave: "documento_antigo", mensagem: OLD_PERSON, pessoaId: "p1" },
    ];
  });

  it("shows, with the documents, only the old ones of the company", async () => {
    await show();
    expect(text()).toContain(OLD);
    for (const other of [OLD_PERSON, NOBODY, EXPIRING, "DA API"]) expect(text()).not.toContain(other);
  });

  it("shows the others with the people, naming whose each is, and none twice", async () => {
    await show([], { step: "socios" });
    expect(text()).toContain(NOBODY);
    expect(text()).toContain(`Ana Ribeiro: ${EXPIRING}`);
    expect(text()).toContain(`Ana Ribeiro: ${OLD_PERSON}`);
    expect(text()).not.toContain(OLD);
    expect(text()).not.toContain("DA API");
    expect(text().split("A soma das participações é")).toHaveLength(2);
  });
});

describe("in any case", () => {
  it("reads the completeness once for each file stored", async () => {
    await show([], { strict: true });
    const count = () =>
      apiFetchMock.mock.calls.filter(([url]) => url === `${DOSSIER}/completeness`).length;
    const start = count();
    send("CARTAO_CNPJ");
    await settle();
    expect(count()).toBe(start + 1);
  });

  it("leaves the name of the file out of the storage, the URLs, the screen and the console", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m));
    await show();
    before = () => {
      throw new ApiError(500, RAW);
    };
    send("CARTAO_CNPJ");
    await settle();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(apiFetchMock.mock.calls.map(([url]) => url).join() + window.location.href).not.toContain(
      "SEGREDO",
    );
    expect(text()).not.toMatch(/SEGREDO|Prisma/);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("ties every control to a label, with no repeated id", async () => {
    empresa = { addressIsVirtual: true };
    declaracoes = { actsForThirdParties: true };
    people = [personBody({ ownershipIsIndirect: true })];
    await show();
    expect(cards()).toHaveLength(9);
    choosePath(PAIR);
    for (const control of document.querySelectorAll<HTMLInputElement>("input, select, textarea")) {
      expect(control.labels?.length, control.id).toBeTruthy();
      for (const id of (control.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean)) {
        expect(document.getElementById(id), id).not.toBeNull();
      }
    }
    const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each([
    ["en", "Company documents", "Used for all currencies"],
    ["es", "Documentos de la empresa", "Se usa para todas las monedas"],
  ] as const)("speaks the language of the screen: %s", async (locale, title, use) => {
    await show([], { locale });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect(text()).toContain(use);
    expect(text()).not.toMatch(/companyRegistration|Usado para/);
  });
});
