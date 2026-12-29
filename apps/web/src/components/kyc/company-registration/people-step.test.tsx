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
import type { RegistrationStep } from "@/lib/onboarding/registration-steps";
import { PERSON_FILE_MAX_MB } from "@/lib/onboarding/files";

type Body = Record<string, unknown>;
type Stored = ReturnType<typeof personBody>;

const VERIFICATION = "/configuracoes/verificacao";
const DOSSIER = "/v1/onboarding/dossier";
const RAW = "PrismaClientKnownRequestError 12345678909 SEGREDO";
const ADDRESS: Record<string, string> = {
  addressStreet: "street",
  addressCity: "city",
  addressState: "state",
  addressPostalCode: "postalCode",
  addressCountry: "country",
};

interface Call {
  method: string;
  path: string;
  body: Body;
  query: Record<string, string>;
}

/** What the API has stored; the requests change it, as the real ones do. */
let people: Stored[];
let calls: Call[];
/** Runs before a change is stored: throw to refuse it, or wait. */
let before: (call: Call) => unknown;
/** Runs after a change is stored: throw to lose the answer. */
let after: (call: Call) => unknown;
let completeness: () => unknown;

const LOST = new TypeError("Failed to fetch");
const settle = () => act(() => vi.advanceTimersByTimeAsync(1000));
const text = () => document.body.textContent ?? "";
const of = (method: string, part = "") =>
  calls.filter((call) => call.method === method && call.path.includes(part));
const reads = () => apiFetchMock.mock.calls.filter(([path]) => path === DOSSIER).length;

function store(person: Stored, body: Body) {
  for (const [key, value] of Object.entries(body)) {
    if (key in ADDRESS) (person.endereco as Body)[ADDRESS[key]!] = value;
    else (person as Body)[key] = key === "ownershipPercent" && value !== null ? String(value) : value;
  }
}

async function change(call: Call): Promise<unknown> {
  await before(call);
  const id = call.path.split("/")[5] ?? "";
  const person = people.find((item) => item.id === id);
  let answer: unknown;
  if (call.path.includes("/documents/")) {
    const owner = people.find((item) => item.id === call.query.personId)!;
    const { issuedAt = null } = call.query;
    owner.documentos = [
      ...owner.documentos.filter((doc) => (doc as Body).type !== id),
      documentBody(id, { issuedAt }),
    ];
    answer = { documentId: `doc-${id}`, type: id, personId: owner.id, issuedAt };
  } else if (call.method === "POST") {
    const created = personBody({ id: `new${people.length + 1}`, fullName: null });
    store(created, call.body);
    people.push(created);
    answer = { id: created.id };
  } else if (call.method === "DELETE") {
    people = people.filter((item) => item !== person);
    answer = { id, removed: true };
  } else {
    if (call.body.acceptsTerms) people.forEach((item) => (item.acceptsTerms = false));
    store(person!, call.body);
    answer = { id };
  }
  await after(call);
  return answer;
}

const page = (step: RegistrationStep, locale = "pt") => (
  <NextIntlClientProvider locale={locale} messages={locale === "pt" ? pt : en}>
    <CompanyRegistration step={step} />
  </NextIntlClientProvider>
);

async function show(stored: Body[] = [], { strict = false, locale = "pt" } = {}) {
  people = stored.map((over, index) => personBody({ id: `p${index + 1}`, ...over }));
  const view = render(page("socios", locale), { wrapper: strict ? StrictMode : undefined });
  await settle();
  calls = [];
  return {
    ...view,
    go: async (next: RegistrationStep) => {
      view.rerender(page(next, locale));
      await settle();
    },
  };
}

const field = (name: string | RegExp) =>
  screen.getByLabelText(name, { selector: "input, select, textarea" }) as HTMLInputElement;
const maybe = (name: string | RegExp) =>
  screen.queryByLabelText(name, { selector: "input, select, textarea" });
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(field(name), { target: { value } });
const pickCountry = (name: string, search: string) => {
  type(name, search);
  fireEvent.keyDown(field(name), { key: "Enter" });
};
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const click = (name: string | RegExp) => fireEvent.click(button(name));
const choose = (question: string | RegExp, option: string | RegExp) =>
  fireEvent.click(within(screen.getByRole("radiogroup", { name: question })).getByLabelText(option));
const errorOf = (name: string | RegExp) => {
  const input = field(name);
  if (input.getAttribute("aria-invalid") !== "true") return null;
  return document.getElementById(`${input.id}-error`)?.textContent ?? "";
};
const list = () => within(screen.getByRole("list", { name: "Pessoas cadastradas" }));
const rows = () => list().getAllByRole("listitem").map((li) => li.textContent ?? "");

const ROLE = "Papel na empresa";
const DOCUMENT = "Documento de identificação";
const FRONT = /^Frente/;
const BACK = /^Verso/;
const PHOTO = /^Página com foto/;
const POWERS = /^Prova de poderes/;
const PROOF = /^Comprovante de endereço/;

const image = (name = "SEGREDO.png", size = 10) => fileOf(name, "image/png", size);
function fileOf(name: string, mime: string, size: number) {
  const file = new File(["x"], name, { type: mime });
  Object.defineProperty(file, "size", { value: size });
  return file;
}
const send = (slot: RegExp, file: File) => fireEvent.change(field(slot), { target: { files: [file] } });
const slot = (name: RegExp) => field(name).closest("[data-slot-type]")!.textContent ?? "";

/** Leaves the next request of this kind waiting. */
function hold(matches: (call: Call) => boolean) {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  before = (call) => (matches(call) ? gate : undefined);
  return async () => {
    release();
    await settle();
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-27T15:00:00Z") });
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  calls = [];
  before = () => {};
  after = () => {};
  completeness = () => completenessBody();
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
    if (url === `${DOSSIER}/completeness`) return completeness();
    if (init?.method) {
      const [path = "", query] = url.split("?");
      const call: Call = {
        method: init.method,
        path,
        body: typeof init.body === "string" ? (JSON.parse(init.body) as Body) : {},
        query: Object.fromEntries(new URLSearchParams(query)),
      };
      calls.push(call);
      return change(call);
    }
    return structuredClone({ ...dossierBody(), pessoas: people });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("list of people", () => {
  it("shows who each one is and what the API still misses of them, files included", async () => {
    completeness = () =>
      completenessBody({
        brl: [
          { ...missing("pessoas", "pessoa_cpf", "p2"), rotulo: "CPF" },
          { ...missing("documentos", "pessoa_cnh_frente", "p2"), rotulo: "CNH (frente)" },
          { ...missing("pessoas", "pelo_menos_um_administrador"), rotulo: "Ao menos um administrador" },
        ],
      });
    await show([
      { fullName: "Ana Maria Ribeiro", roles: ["SOCIO", "ADMIN"], ownershipPercent: "60", officerTitle: "CEO" },
      { fullName: "Carlos Mendes", roles: ["SOCIO"], ownershipPercent: "39.5" },
    ]);
    const [ana, carlos] = rows();
    expect(ana).toContain("AR");
    expect(ana).toContain("Ana Maria Ribeiro");
    expect(ana).toContain("Sócio(a) e administrador(a) · 60% · CEO");
    expect(ana).toContain("Cadastro completo");
    expect(carlos).toContain("CM");
    expect(carlos).toContain("Sócio(a) · 39,5%");
    expect(carlos).toContain("Falta: CPF, CNH (frente)");
    expect(carlos).not.toContain("Cadastro completo");
    expect(screen.getAllByRole("note").map((n) => n.textContent).join()).toContain(
      "Ao menos um administrador",
    );
  });

  it("does not call anyone complete without a reading, or with an old one", async () => {
    await show([{}]);
    expect(rows()[0]).toContain("Cadastro completo");
    const answer = completeness;
    let finish: () => void = () => {};
    completeness = () => new Promise((resolve) => (finish = () => resolve(answer())));
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    click("Salvar pessoa");
    await settle();
    expect(rows()).toHaveLength(2);
    expect(text()).not.toContain("Cadastro completo");
    finish();
    await settle();
    expect(rows()[1]).toContain("Cadastro completo");
    cleanup();
    completeness = () => {
      throw new ApiError(500, RAW);
    };
    await show([{}]);
    expect(rows()[0]).not.toContain("Cadastro completo");
  });

  it("removes only after the confirmation", async () => {
    await show([{}, { fullName: "Carlos Mendes" }]);
    click("Remover Carlos Mendes");
    const dialog = () => within(screen.getByRole("dialog"));
    expect(dialog().getByText(/Remover Carlos Mendes/)).toBeTruthy();
    fireEvent.click(dialog().getByRole("button", { name: "Cancelar" }));
    expect(calls).toEqual([]);
    click("Remover Carlos Mendes");
    before = () => {
      throw LOST;
    };
    fireEvent.click(dialog().getByRole("button", { name: "Remover" }));
    await settle();
    expect(dialog().getByRole("alert").textContent).toContain("Não foi possível remover");
    before = () => {};
    fireEvent.click(dialog().getByRole("button", { name: "Remover" }));
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(rows()).toHaveLength(1);
    expect(people.map((person) => person.id)).toEqual(["p1"]);
  });

  it("takes as removed whoever is no longer there, even without the answer", async () => {
    await show([{}, { fullName: "Carlos Mendes" }]);
    after = () => {
      throw LOST;
    };
    click("Remover Carlos Mendes");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remover" }));
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it("has one person accepting the terms, and nobody chosen at first", async () => {
    await show([{}, { fullName: "Carlos Mendes" }]);
    const terms = "Quem aceita os termos pela empresa";
    const chosen = () =>
      (within(screen.getByRole("radiogroup", { name: terms })).getAllByRole("radio") as HTMLInputElement[])
        .map((radio) => radio.checked);
    expect(chosen()).toEqual([false, false]);
    choose(terms, "Ana Ribeiro");
    await settle();
    expect(of("PATCH")).toMatchObject([{ path: `${DOSSIER}/people/p1`, body: { acceptsTerms: true } }]);
    choose(terms, "Carlos Mendes");
    await settle();
    expect(chosen()).toEqual([false, true]);
    before = () => {
      throw LOST;
    };
    choose(terms, "Ana Ribeiro");
    await settle();
    expect(chosen()).toEqual([false, true]);
    expect(text()).toContain("Não foi possível salvar.");
  });
});

describe("fields of each role", () => {
  const INDIRECT = "A participação é por meio de outra empresa?";
  it.each([
    ["Sócio", { share: true, title: false, powers: false }],
    ["Administrador", { share: false, title: true, powers: true }],
    ["Os dois", { share: true, title: true, powers: false }],
  ])("%s", async (role, expected) => {
    await show();
    click("Adicionar pessoa");
    expect(maybe("Participação (%)") ?? maybe("Cargo") ?? maybe(POWERS)).toBeNull();
    choose(ROLE, role);
    expect(maybe("Participação (%)") !== null).toBe(expected.share);
    expect(screen.queryByRole("radiogroup", { name: INDIRECT }) !== null).toBe(expected.share);
    expect(maybe("Cargo") !== null).toBe(expected.title);
    expect(maybe(POWERS) !== null).toBe(expected.powers);
  });

  it("offers the 23 titles of the API", async () => {
    await show();
    click("Adicionar pessoa");
    choose(ROLE, "Administrador");
    const values = [...(field("Cargo") as unknown as HTMLSelectElement).options].map((o) => o.value);
    expect(values.filter(Boolean)).toHaveLength(23);
    expect(new Set(values).size).toBe(24);
    expect(values).toContain("COMPTROLLER");
  });

  it("is not held by a malformed field that the role hides", async () => {
    await show();
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    choose(ROLE, "Sócio");
    type("Participação (%)", "400");
    fireEvent.blur(field("Participação (%)"));
    expect(errorOf("Participação (%)")).toContain("maior que 0 e até 100");
    expect(button("Salvar pessoa").disabled).toBe(true);
    choose(ROLE, "Administrador");
    click("Salvar pessoa");
    await settle();
    expect(of("POST")[0]!.body).toEqual({ fullName: "Carlos Mendes", roles: ["ADMIN"] });
  });
});

describe("saving a person", () => {
  it("stores each field in the format of the API, in one request", async () => {
    await show();
    click("Adicionar pessoa");
    type("Nome completo", " Carlos Mendes ");
    type("CPF", "12345678909");
    type("Data de nascimento", "22071984");
    pickCountry("Nacionalidade", "brasil");
    pickCountry("País de nascimento", "brasil");
    choose(ROLE, "Os dois");
    type("Participação (%)", "33,33");
    choose(/por meio de outra empresa/, "Não");
    type("Cargo", "MANAGING_PARTNER");
    type("E-mail da pessoa", "carlos@nova.com.br");
    type("Telefone", "(68) 99999-0000");
    type("Rua, número e complemento", "Rua das Acácias, 210");
    type("Cidade", "Rio Branco");
    type("Estado", "AC");
    type("CEP", "69918110");
    choose(DOCUMENT, "CNH");
    type("Número", "06212345678");
    pickCountry("País emissor", "brasil");
    type("Data de validade", "10052031");
    click("Salvar pessoa");
    await settle();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "POST", path: `${DOSSIER}/people` });
    expect(calls[0]!.body).toEqual({
      fullName: "Carlos Mendes",
      cpf: "12345678909",
      dateOfBirth: "1984-07-22",
      nationality: "BR",
      birthCountry: "BR",
      roles: ["SOCIO", "ADMIN"],
      ownershipPercent: 33.33,
      ownershipIsIndirect: false,
      officerTitle: "MANAGING_PARTNER",
      email: "carlos@nova.com.br",
      phone: "(68) 99999-0000",
      addressStreet: "Rua das Acácias, 210",
      addressCity: "Rio Branco",
      addressState: "AC",
      addressPostalCode: "69918110",
      addressCountry: "BR",
      docType: "CNH",
      docNumber: "06212345678",
      docIssuerCountry: "BR",
      docExpiryDate: "2031-05-10",
    });
    expect(maybe("Nome completo")).toBeNull();
    expect(rows()[0]).toContain("Carlos Mendes");
  });

  it("only sends what changed when editing, and null for what was cleared", async () => {
    await show([{ phone: "(68) 99999-0000", cpf: "12345678909" }]);
    click("Editar Ana Ribeiro");
    expect(field("CPF").value).toBe("123.456.789-09");
    type("Telefone", "");
    click("Salvar pessoa");
    await settle();
    expect(calls).toMatchObject([
      { method: "PATCH", path: `${DOSSIER}/people/p1`, body: { phone: null } },
    ]);
    expect(Object.keys(calls[0]!.body)).toEqual(["phone"]);
  });

  it("creates one person on a double click", async () => {
    await show();
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    const release = hold((call) => call.method === "POST");
    const save = button("Salvar pessoa");
    act(() => {
      save.click();
      save.click();
    });
    fireEvent.click(save);
    await release();
    expect(of("POST")).toHaveLength(1);
    expect(rows()).toHaveLength(1);
  });

  it("finds, instead of creating again, the person whose answer was lost", async () => {
    await show([{ fullName: "Carlos Mendes" }]);
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    after = (call) => {
      if (call.method === "POST") throw LOST;
    };
    const readsBefore = reads();
    click("Salvar pessoa");
    await settle();
    expect(reads()).toBe(readsBefore + 1);
    expect(of("POST")).toHaveLength(1);
    expect(people).toHaveLength(2);
    expect(rows()).toHaveLength(2);
    expect(maybe("Nome completo")).toBeNull();
  });

  it("reads the registration again before trying again", async () => {
    await show();
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    // The answer is lost, and so is the reading right after it.
    const answer = apiFetchMock.getMockImplementation()!;
    let offline = false;
    apiFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (offline && url === DOSSIER) throw LOST;
      return answer(url, init);
    });
    after = (call) => {
      if (call.method !== "POST") return;
      offline = true;
      throw new ApiError(504, RAW);
    };
    click("Salvar pessoa");
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível salvar.");
    expect(field("Nome completo").value).toBe("Carlos Mendes");
    expect(text()).not.toContain("Prisma");
    offline = false;
    type("Telefone", "(68) 99999-0000");
    click("Salvar pessoa");
    await settle();
    expect(of("POST")).toHaveLength(1);
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ phone: "(68) 99999-0000" });
    expect(rows()).toHaveLength(1);
  });

  /** Creates Carlos and loses the answer; the registration cannot be read until `back`. */
  async function loseCarlos() {
    const answer = apiFetchMock.getMockImplementation()!;
    let offline = false;
    apiFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (offline && url === DOSSIER) throw LOST;
      return answer(url, init);
    });
    after = (call) => {
      if (call.method !== "POST") return;
      after = () => {};
      offline = true;
      throw LOST;
    };
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    type("CPF", "12345678909");
    type("Telefone", "(68) 99999-0000");
    click("Salvar pessoa");
    await settle();
    return { back: () => (offline = false) };
  }
  const CARLOS = {
    id: "new1",
    fullName: "Carlos Mendes",
    cpf: "12345678909",
    phone: "(68) 99999-0000",
  };
  async function saveMaria() {
    type("Nome completo", "Maria Souza");
    type("Cidade", "Xapuri");
    click("Salvar pessoa");
    await settle();
  }

  it("does not create again after cancelling a try that is not known to have failed", async () => {
    await show();
    const { back } = await loseCarlos();
    click("Cancelar");
    expect(screen.queryByRole("list", { name: "Pessoas cadastradas" })).toBeNull();
    back();
    click("Adicionar pessoa");
    await settle();
    // There to be seen, before anyone types the same person again.
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain("Carlos Mendes");
    expect(of("POST")).toHaveLength(1);
  });

  it("never changes, from a new form, the person of a cancelled try", async () => {
    await show();
    const { back } = await loseCarlos();
    click("Cancelar");
    back();
    click("Adicionar pessoa");
    await settle();
    await saveMaria();
    expect(of("PATCH")).toEqual([]);
    expect(people).toHaveLength(2);
    expect(people[0]).toMatchObject({ ...CARLOS, endereco: { city: null } });
    expect(people[1]).toMatchObject({ fullName: "Maria Souza", cpf: null, phone: null });
    expect(rows()).toHaveLength(2);
  });

  it.each([
    ["is answered", false],
    ["loses its answer", true],
  ])("never does it either when the creation, still on its way, %s", async (_name, lost) => {
    await show();
    const release = hold((call) => call.body.fullName === "Carlos Mendes");
    if (lost) {
      after = (call) => {
        if (call.body.fullName === "Carlos Mendes") throw LOST;
      };
    }
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    type("CPF", "12345678909");
    type("Telefone", "(68) 99999-0000");
    click("Salvar pessoa");
    await settle();
    click("Cancelar");
    click("Adicionar pessoa");
    click("Adicionar pessoa");
    await settle();
    const openedEarly = maybe("Nome completo") !== null;
    await release();
    await saveMaria();
    expect(of("PATCH")).toEqual([]);
    expect(people).toHaveLength(2);
    expect(people[0]).toMatchObject({ ...CARLOS, endereco: { city: null } });
    expect(people[1]).toMatchObject({ fullName: "Maria Souza", cpf: null, phone: null });
    expect(openedEarly).toBe(false);
  });

  it("does not open a new form until the list could be updated", async () => {
    await show();
    const { back } = await loseCarlos();
    click("Cancelar");
    click("Adicionar pessoa");
    await settle();
    expect(maybe("Nome completo")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível atualizar a lista.");
    click("Tentar de novo");
    await settle();
    expect(maybe("Nome completo")).toBeNull();
    back();
    click("Tentar de novo");
    await settle();
    expect(field("Nome completo").value).toBe("");
    expect(text()).not.toContain("Não foi possível atualizar a lista.");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain("Carlos Mendes");
  });

  it("leaves nothing of the older version when trying again in the same form", async () => {
    await show();
    const { back } = await loseCarlos();
    back();
    type("Telefone", "");
    click("Salvar pessoa");
    await settle();
    expect(of("POST")).toHaveLength(1);
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ ...CARLOS, phone: null });
    // The whole form, and not only what was touched.
    expect(of("PATCH")[0]!.body).toMatchObject({ phone: null, email: null, addressCity: null });
  });

  it.each([
    ["answered", false],
    ["lost", true],
  ])("keeps what was cleared while the creation was on its way (%s)", async (_name, lost) => {
    await show();
    const release = hold((call) => call.method === "POST");
    if (lost) {
      after = (call) => {
        if (call.method === "POST") throw LOST;
      };
    }
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    type("Telefone", "(68) 99999-0000");
    click("Salvar pessoa");
    await settle();
    type("Telefone", "");
    await release();
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ phone: null });
    expect(maybe("Nome completo")).toBeNull();
  });

  it("does not store what was typed after the save and then cancelled", async () => {
    await show();
    const release = hold((call) => call.method === "POST");
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    click("Salvar pessoa");
    await settle();
    type("Cidade", "Xapuri");
    click("Cancelar");
    await release();
    expect(of("PATCH")).toEqual([]);
    expect(rows()).toHaveLength(1);
  });

  it("takes as another person the one added after a creation cancelled halfway", async () => {
    await show();
    const release = hold((call) => call.method === "POST");
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    click("Salvar pessoa");
    await settle();
    click("Cancelar");
    await release();
    expect(rows()).toHaveLength(1);
    // Two people may have the same name.
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    click("Salvar pessoa");
    await settle();
    expect(of("POST")).toHaveLength(2);
    expect(people).toHaveLength(2);
  });

  it("creates on the new try when the first one did not get there", async () => {
    await show();
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    before = () => {
      throw LOST;
    };
    click("Salvar pessoa");
    await settle();
    before = () => {};
    const readsBefore = reads();
    click("Tentar de novo");
    await settle();
    expect(reads()).toBe(readsBefore + 1);
    expect(people).toHaveLength(1);
    expect(rows()).toHaveLength(1);
  });

  it.each([
    ["creating", [{}], "Adicionar pessoa"],
    ["editing", [{}, { fullName: "Carlos Mendes" }], "Editar Carlos Mendes"],
  ])("shows a 409 in the CPF when %s, and never speaks of the CNPJ", async (_name, stored, open) => {
    await show(stored);
    click(open);
    type("Nome completo", "Carlos Mendes");
    type("CPF", "12345678909");
    before = () => {
      throw new ApiError(409, RAW);
    };
    click("Salvar pessoa");
    await settle();
    expect(errorOf("CPF")).toBe("Já existe uma pessoa com este CPF neste cadastro.");
    expect(document.activeElement).toBe(field("CPF"));
    expect(text()).not.toMatch(/CNPJ|Prisma/);
    expect(people).toHaveLength(stored.length);
    before = () => {};
    type("CPF", "");
    click("Salvar pessoa");
    await settle();
    expect(maybe("Nome completo")).toBeNull();
  });

  it("shows a 400 in the field the API names", async () => {
    await show();
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    type("E-mail da pessoa", "carlos@nova.com.br");
    before = () => {
      throw new ApiError(400, "email must be an email");
    };
    click("Salvar pessoa");
    await settle();
    expect(errorOf("E-mail da pessoa")).toContain("não foi aceito");
    expect(errorOf("Nome completo")).toBeNull();
    expect(text()).not.toContain("must be");
  });

  it("asks for the name, the only thing a person cannot be saved without", async () => {
    await show();
    click("Adicionar pessoa");
    type("Cidade", "Rio Branco");
    click("Salvar pessoa");
    await settle();
    expect(calls).toEqual([]);
    expect(errorOf("Nome completo")).toContain("Informe o nome completo");
    expect(document.activeElement).toBe(field("Nome completo"));
  });

  it("drops what was typed on Cancelar", async () => {
    await show([{}]);
    click("Editar Ana Ribeiro");
    type("Nome completo", "Outra");
    click("Cancelar");
    await settle();
    expect(calls).toEqual([]);
    expect(rows()[0]).toContain("Ana Ribeiro");
    expect(document.activeElement).toBe(button("Adicionar pessoa"));
  });
});

describe("identity document", () => {
  it("has two sides for the CNH and for the RNM/CRNM, and one page for the passport", async () => {
    await show();
    click("Adicionar pessoa");
    const NOTICE = "A Avenia pode não aceitar este documento para contas em dólar e euro.";
    expect(maybe(FRONT) ?? maybe(BACK) ?? maybe(PHOTO)).toBeNull();
    choose(DOCUMENT, "CNH");
    expect([maybe(FRONT), maybe(BACK), maybe(PHOTO)].map(Boolean)).toEqual([true, true, false]);
    choose(DOCUMENT, "Passaporte");
    expect([maybe(FRONT), maybe(BACK), maybe(PHOTO)].map(Boolean)).toEqual([false, false, true]);
    choose(DOCUMENT, /RNM\/CRNM/);
    expect([maybe(FRONT), maybe(BACK), maybe(PHOTO)].map(Boolean)).toEqual([true, true, false]);
    expect(text()).toContain(NOTICE);
    expect(field(FRONT).accept).toBe("image/jpeg,image/png");
    expect(text()).toContain("JPG ou PNG, até 10 MB.");
  });

  it("saves the person and the kind of document before sending, once for both sides", async () => {
    await show();
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    choose(DOCUMENT, "CNH");
    send(FRONT, image());
    send(BACK, image());
    expect(slot(FRONT)).toContain("Enviando…");
    await settle();
    expect(calls.map((call) => `${call.method} ${call.path.split("/").pop()}`)).toEqual([
      "POST people",
      "POST CNH_FRENTE",
      "POST CNH_VERSO",
    ]);
    expect(calls[0]!.body).toMatchObject({ docType: "CNH" });
    expect(of("POST", "CNH_FRENTE")[0]!.query).toEqual({ personId: "new1" });
    expect(slot(FRONT)).toContain("Pronto");
    expect(slot(BACK)).toContain("Pronto");
    click("Salvar pessoa");
    await settle();
    expect(of("POST", "people")).toHaveLength(1);
    expect(rows()).toHaveLength(1);
  });

  it.each([
    ["Passaporte", "PASSAPORTE", PHOTO],
    [/RNM\/CRNM/, "RNM_CRNM_FRENTE", FRONT],
  ])("sends %s as %s", async (kind, sent, side) => {
    await show([{}]);
    click("Editar Ana Ribeiro");
    choose(DOCUMENT, kind);
    send(side, image());
    await settle();
    expect(of("PATCH")).toHaveLength(1);
    expect(of("POST").map((call) => call.path.split("/").pop())).toEqual([sent]);
    expect(slot(side)).toContain("Pronto");
  });

  it("never shows the file of another kind of document as ready", async () => {
    await show([
      { docType: "CNH", docNumber: "123", documentos: [documentBody("CNH_FRENTE"), documentBody("CNH_VERSO")] },
    ]);
    click("Editar Ana Ribeiro");
    expect(slot(FRONT)).toContain("Pronto");
    choose(DOCUMENT, /RNM\/CRNM/);
    expect(slot(FRONT)).not.toContain("Pronto");
    expect(slot(BACK)).not.toContain("Pronto");
    // The number was of the other document too.
    expect(field("Número").value).toBe("");
    choose(DOCUMENT, "Passaporte");
    expect(slot(PHOTO)).not.toContain("Pronto");
    choose(DOCUMENT, "CNH");
    expect(slot(FRONT)).toContain("Pronto");
    expect(field("Número").value).toBe("123");
  });

  it("does not take for the new kind a file that was on its way", async () => {
    await show([{ docType: "CNH" }]);
    click("Editar Ana Ribeiro");
    const release = hold((call) => call.path.includes("CNH_FRENTE"));
    send(FRONT, image());
    await settle();
    choose(DOCUMENT, /RNM\/CRNM/);
    expect(slot(FRONT)).not.toContain("Enviando…");
    await release();
    expect(slot(FRONT)).not.toContain("Pronto");
    expect(slot(FRONT)).toContain("Enviar arquivo");
  });

  it("asks for the expiry date without holding the save", async () => {
    await show([{}]);
    click("Editar Ana Ribeiro");
    fireEvent.blur(field("Data de validade"));
    expect(errorOf("Data de validade")).toContain("Informe a data de validade do documento.");
    expect(button("Salvar pessoa").disabled).toBe(false);
  });
});

describe("files", () => {
  const openCnh = async () => {
    await show([{ docType: "CNH" }]);
    click("Editar Ana Ribeiro");
  };
  const TOO_LARGE = "Arquivo grande demais para envio. Tente um arquivo menor.";

  it("refuses in the browser a file above the limit, and takes one at the limit", async () => {
    await openCnh();
    const limit = PERSON_FILE_MAX_MB * 1024 * 1024;
    expect(limit).toBe(10_485_760);
    send(FRONT, image("a.png", limit + 1));
    await settle();
    expect(calls).toEqual([]);
    expect(slot(FRONT)).toContain(TOO_LARGE);
    send(FRONT, image("a.png", limit));
    await settle();
    expect(slot(FRONT)).toContain("Pronto");
    expect(slot(FRONT)).not.toContain(TOO_LARGE);
  });

  it("says the same on a 413 of the server", async () => {
    await openCnh();
    before = () => {
      throw new ApiError(413, RAW);
    };
    send(FRONT, image());
    await settle();
    expect(slot(FRONT)).toContain(TOO_LARGE);
    expect(slot(FRONT)).not.toContain("Pronto");
    expect(text()).not.toContain("Prisma");
  });

  it("refuses a PDF as identity, but takes it as the proof of powers", async () => {
    await show([{ docType: "CNH", roles: ["ADMIN"] }]);
    click("Editar Ana Ribeiro");
    const pdf = () => fileOf("a.pdf", "application/pdf", 10);
    send(FRONT, pdf());
    await settle();
    expect(calls).toEqual([]);
    expect(slot(FRONT)).toContain("Envie um arquivo JPG ou PNG.");
    expect(slot(POWERS)).toContain("PDF, JPG ou PNG, até 10 MB.");
    expect(slot(PROOF)).toContain("PDF, JPG ou PNG, até 10 MB.");
    send(POWERS, pdf());
    await settle();
    expect(of("POST").map((call) => call.path.split("/").pop())).toEqual(["PROVA_PODERES"]);
    expect(slot(POWERS)).toContain("Pronto");
  });

  it("offers to try again, with the same file, when the sending fails", async () => {
    await openCnh();
    before = () => {
      throw LOST;
    };
    send(FRONT, image());
    await settle();
    expect(slot(FRONT)).toContain("Não foi possível enviar o arquivo.");
    before = () => {};
    click(/Tentar de novo.*Frente/);
    await settle();
    expect(of("POST", "CNH_FRENTE")).toHaveLength(2);
    expect(slot(FRONT)).toContain("Pronto");
  });

  it("sends nothing before the person can be saved, and says why", async () => {
    await show();
    click("Adicionar pessoa");
    choose(DOCUMENT, "CNH");
    send(FRONT, image());
    await settle();
    expect(calls).toEqual([]);
    expect(slot(FRONT)).toContain("Corrija os dados da pessoa para enviar o arquivo.");
    expect(errorOf("Nome completo")).toContain("Informe o nome completo");
  });

  it("only sends the proof of address with its date, which goes in the query", async () => {
    await show([{}]);
    click("Editar Ana Ribeiro");
    const pdf = fileOf("SEGREDO.pdf", "application/pdf", 10);
    send(PROOF, pdf);
    await settle();
    expect(calls).toEqual([]);
    expect(errorOf("Data de emissão")).toContain("Informe a data de emissão");
    type("Data de emissão", "28122026");
    send(PROOF, pdf);
    await settle();
    expect(calls).toEqual([]);
    type("Data de emissão", "02122026");
    send(PROOF, pdf);
    await settle();
    expect(calls).toMatchObject([
      {
        path: `${DOSSIER}/documents/COMPROVANTE_ENDERECO_PESSOA`,
        query: { personId: "p1", issuedAt: "2026-12-02" },
      },
    ]);
    expect(slot(PROOF)).toContain("Pronto");
    type("Data de emissão", "03122026");
    expect(text()).toContain("Para mudar a data, envie o arquivo de novo.");
  });

  it("waits for the file on its way before closing, and stays if it fails", async () => {
    await openCnh();
    let fail: (error: Error) => void = () => {};
    before = () => new Promise((_resolve, reject) => (fail = reject));
    send(FRONT, image());
    await settle();
    click("Salvar pessoa");
    await settle();
    expect(maybe("Nome completo")).not.toBeNull();
    fail(LOST);
    await settle();
    expect(slot(FRONT)).toContain("Não foi possível enviar o arquivo.");
  });
});

describe("notices, which hold nothing", () => {
  it("tells the sum of the shares when the API notices it", async () => {
    completeness = () => ({
      ...completenessBody(),
      avisos: [{ chave: "soma_participacoes", mensagem: "x" }],
    });
    await show([
      { roles: ["SOCIO"], ownershipPercent: "33.33" },
      { fullName: "Carlos Mendes", roles: ["ADMIN"], ownershipPercent: "40" },
    ]);
    expect(text()).toContain("A soma das participações é 33,33%. Inclua todos os sócios.");
    expect(button("Continuar").disabled).toBe(false);
  });

  it("tells that an administrator is needed, and goes on without anyone", async () => {
    await show();
    expect(text()).toContain("Pelo menos uma pessoa precisa ser administradora.");
    expect(text()).not.toContain("A soma das participações");
    click("Continuar");
    await settle();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`${VERIFICATION}/empresa?etapa=documentos`);
  });

  it("tells the rule of the Avenia about the US, whatever the country", async () => {
    await show();
    click("Adicionar pessoa");
    expect(text()).toContain(
      "Pagamentos internacionais não ficam disponíveis para pessoas com nacionalidade ou residência nos EUA, por regra da Avenia.",
    );
    type("Nome completo", "Carlos Mendes");
    pickCountry("Nacionalidade", "estados unidos");
    click("Salvar pessoa");
    await settle();
    expect(people[0]).toMatchObject({ nationality: "US" });
  });
});

describe("leaving with a person open", () => {
  it("saves it on Continuar", async () => {
    await show([{}]);
    click("Editar Ana Ribeiro");
    type("Telefone", "(68) 99999-0000");
    click("Continuar");
    await settle();
    expect(of("PATCH")).toHaveLength(1);
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`${VERIFICATION}/empresa?etapa=documentos`);
  });

  it("is held only by a malformed field", async () => {
    await show([{}]);
    click("Editar Ana Ribeiro");
    expect(button("Continuar").disabled).toBe(false);
    type("CPF", "123");
    expect(button("Continuar").disabled).toBe(true);
    expect(text()).toContain("Corrija o campo marcado da pessoa em edição para continuar");
    type("CPF", "");
    expect(button("Continuar").disabled).toBe(false);
  });

  it("warns before losing what cannot be saved", async () => {
    await show([{}]);
    click("Editar Ana Ribeiro");
    type("CPF", "123");
    click("Salvar e continuar depois");
    await settle();
    expect(router.push).not.toHaveBeenCalled();
    expect(text()).toContain("A pessoa em edição não foi salva");
    click("Corrigir");
    expect(document.activeElement).toBe(field("CPF"));
    click("Salvar e continuar depois");
    await settle();
    click("Sair assim mesmo");
    expect(router.push).toHaveBeenCalledExactlyOnceWith(VERIFICATION);
    expect(calls).toEqual([]);
  });

  it("stays when the save fails", async () => {
    await show([{}]);
    click("Editar Ana Ribeiro");
    type("Telefone", "(68) 99999-0000");
    before = () => {
      throw new ApiError(401, RAW);
    };
    click("Voltar");
    await settle();
    expect(router.push).not.toHaveBeenCalled();
    expect(text()).toContain("Sua sessão terminou.");
    expect(field("Telefone").value).toBe("(68) 99999-0000");
  });

  it("keeps the form when the step changes by the browser", async () => {
    const view = await show([{}]);
    click("Editar Ana Ribeiro");
    type("CPF", "123");
    await view.go("atividade");
    await view.go("socios");
    expect(field("CPF").value).toBe("123");
  });
});

describe("on a phone, in four steps", () => {
  const hidden = (name: string | RegExp) => field(name).closest("section")!.className.includes("max-md:hidden");

  it("shows one part at a time and saves at the end", async () => {
    await show();
    click("Adicionar pessoa");
    expect(text()).toContain("Passo 1 de 4");
    expect([hidden("Nome completo"), hidden("Telefone"), hidden("Cidade"), hidden("Número")]).toEqual([
      false, true, true, true,
    ]);
    type("Nome completo", "Carlos Mendes");
    type("CPF", "123");
    click("Próximo");
    expect(text()).toContain("Passo 1 de 4");
    expect(document.activeElement).toBe(field("CPF"));
    type("CPF", "12345678909");
    click("Próximo");
    expect(text()).toContain("Passo 2 de 4");
    expect(hidden("Nome completo")).toBe(true);
    expect(hidden("Telefone")).toBe(false);
    click("Próximo");
    click("Próximo");
    expect(text()).toContain("Passo 4 de 4");
    expect(hidden("Número")).toBe(false);
    expect(screen.queryByRole("button", { name: "Próximo" })).toBeNull();
    click("Passo anterior");
    expect(text()).toContain("Passo 3 de 4");
    expect(calls).toEqual([]);
  });

  it("goes back to the part of the field that was refused", async () => {
    await show();
    click("Adicionar pessoa");
    type("Nome completo", "Carlos Mendes");
    type("CPF", "12345678909");
    for (let i = 0; i < 3; i++) click("Próximo");
    before = () => {
      throw new ApiError(409, RAW);
    };
    click("Salvar pessoa");
    await settle();
    expect(text()).toContain("Passo 1 de 4");
    expect(document.activeElement).toBe(field("CPF"));
  });
});

describe("in any case", () => {
  it("reads the completeness once for each thing saved", async () => {
    await show([{ docType: "CNH" }], { strict: true });
    const count = () =>
      apiFetchMock.mock.calls.filter(([path]) => path === `${DOSSIER}/completeness`).length;
    const start = count();
    click("Editar Ana Ribeiro");
    type("Telefone", "(68) 99999-0000");
    send(FRONT, image());
    await settle();
    expect(of("PATCH")).toHaveLength(1);
    // StrictMode only repeats the effects of the mounting.
    expect(count()).toBe(start + 1);
    click("Salvar pessoa");
    await settle();
    expect(count()).toBe(start + 1);
  });

  it("reads the completeness once when Continuar saves the person and changes the step", async () => {
    const view = await show([{}]);
    const count = () =>
      apiFetchMock.mock.calls.filter(([path]) => path === `${DOSSIER}/completeness`).length;
    const start = count();
    click("Editar Ana Ribeiro");
    type("Telefone", "(68) 99999-0000");
    click("Continuar");
    await settle();
    await view.go("documentos");
    expect(of("PATCH")).toHaveLength(1);
    expect(count()).toBe(start + 1);
  });

  it("leaves what was typed out of the storage, the URLs and the console", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m));
    await show();
    click("Adicionar pessoa");
    type("Nome completo", "SEGREDO");
    type("CPF", "12345678909");
    choose(DOCUMENT, "CNH");
    type("Número", "987654321");
    before = (call) => {
      if (call.path.includes("documents")) throw new ApiError(500, RAW);
    };
    send(FRONT, image());
    await settle();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    const urls = apiFetchMock.mock.calls.map(([url]) => url).join();
    expect(urls + window.location.href).not.toMatch(/SEGREDO|12345678909|987654321/);
    // Neither the name of the file nor the message of the server.
    expect(text()).not.toMatch(/SEGREDO\.png|Prisma/);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("ties every control to a label, with no repeated id", async () => {
    await show([{ docType: "RNM_CRNM", roles: ["ADMIN"] }]);
    click("Editar Ana Ribeiro");
    fireEvent.blur(field("Data de validade"));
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

  it("speaks the language of the screen", async () => {
    await show([{ roles: ["SOCIO"], ownershipPercent: "33.5" }], { locale: "en" });
    expect(text()).toContain("33.5%");
    fireEvent.click(screen.getByRole("button", { name: "Edit Ana Ribeiro" }));
    expect((screen.getByLabelText("Ownership (%)") as HTMLInputElement).value).toBe("33.5");
  });
});
