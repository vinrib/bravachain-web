// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import { ApiError } from "@/lib/client-api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("token=sample"),
}));

const apiFetchMock = vi.fn();
const signupMock = vi.fn();

vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return {
    ...actual,
    apiFetch: (...args: unknown[]) => apiFetchMock(...args),
    signup: (...args: unknown[]) => signupMock(...args),
    verifyEmail: () => Promise.resolve({ verified: true, message: "E-mail confirmado." }),
  };
});

import { VerificationPanel as Panel } from "@/components/kyc/verification-panel";
import { VerifyEmailView } from "@/components/auth/verify-email-view";
import { RegisterForm } from "@/components/auth/register-form";
import { useKycState } from "@/lib/hooks";
import RetornoPage from "@/app/(dashboard)/cadastro/retorno/page";

const Intl = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="pt" messages={pt}>
    {children}
  </NextIntlClientProvider>
);

/** The panel gets the status read from its screen. */
const PanelWithStatus = () => <Panel kyc={useKycState()} />;
const VerificationPanel = () => (
  <Intl>
    <PanelWithStatus />
  </Intl>
);
const KycRetornoPage = () => (
  <Intl>
    <RetornoPage />
  </Intl>
);

const RAW = "Nenhum provedor de KYC configurado. Defina PAYMENT_PROVIDER=avenia.";

/** Serves the BFF calls: each `/kyc/status` read takes the next value in line. */
function serve({ statuses, submit }: { statuses: unknown[]; submit?: unknown }) {
  let reads = 0;
  apiFetchMock.mockImplementation((path: string) => {
    if (path === "/kyc/status") {
      const next = statuses[Math.min(reads++, statuses.length - 1)];
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    }
    if (path === "/kyc/submit") {
      return submit instanceof Error ? Promise.reject(submit) : Promise.resolve(submit);
    }
    return Promise.resolve({ name: "Exportadora Exemplo" });
  });
}

const statusReads = () => apiFetchMock.mock.calls.filter(([p]) => p === "/kyc/status").length;

async function startFromPanel(button: RegExp) {
  render(<VerificationPanel />);
  fireEvent.click(await screen.findByRole("button", { name: button }));
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});
afterEach(cleanup);

describe("KYC submit response", () => {
  it("re-reads the status instead of overriding it when the response has no links nor status", async () => {
    serve({
      statuses: [{ localKycStatus: "REJECTED" }],
      submit: { attemptId: "" },
    });

    await startFromPanel(/Tentar novamente/);

    await waitFor(() => expect(statusReads()).toBe(2));
    expect(await screen.findByText("Verificação não aprovada")).toBeTruthy();
    expect(screen.queryByText("Verificação necessária")).toBeNull();
  });

  it("drops an override from an earlier submit when the next response is empty", async () => {
    // First submit answers REJECTED (kept as override); the second one is empty.
    const submits = [{ localKycStatus: "REJECTED" }, { attemptId: "" }];
    const statuses = [{ localKycStatus: "NOT_SUBMITTED" }, { localKycStatus: "PENDING" }];
    apiFetchMock.mockImplementation((path: string) => {
      if (path === "/kyc/status") return Promise.resolve(statuses.shift());
      if (path === "/kyc/submit") return Promise.resolve(submits.shift());
      return Promise.resolve({ name: "Exportadora Exemplo" });
    });

    await startFromPanel(/Iniciar verificação da conta/);
    expect(await screen.findByText("Verificação não aprovada")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /Tentar novamente/ }));

    expect(await screen.findByText("Verificação pendente")).toBeTruthy();
    expect(screen.queryByText("Verificação não aprovada")).toBeNull();
    expect(statusReads()).toBe(2);
  });

  it("treats an unrecognized status without links the same way", async () => {
    serve({
      statuses: [{ localKycStatus: "REJECTED" }, { localKycStatus: "APPROVED" }],
      submit: { status: "SOMETHING_ELSE", attemptId: "" },
    });

    await startFromPanel(/Tentar novamente/);

    expect(await screen.findByText("Identidade aprovada")).toBeTruthy();
  });

  it("shows approved for ready + APPROVED with an empty attemptId", async () => {
    serve({
      statuses: [{ localKycStatus: "NOT_SUBMITTED" }],
      submit: { ready: true, localKycStatus: "APPROVED", attemptId: "" },
    });

    await startFromPanel(/Iniciar verificação da conta/);

    expect(await screen.findByText("Identidade aprovada")).toBeTruthy();
    expect(statusReads()).toBe(1);
  });

  it.each([
    [
      "INDIVIDUAL",
      "Verificação aprovada",
      "A Avenia aprovou a sua verificação de identidade. Saques via Pix estão disponíveis.",
    ],
    [null, "Identidade aprovada", "A Avenia aprovou a verificação de identidade."],
  ])("approved panel for account type %s says only what is known", async (type, title, text) => {
    serve({ statuses: [{ localKycStatus: "APPROVED", accountType: type }] });

    render(<VerificationPanel />);

    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/empresa foi verificada|acesso completo/);
  });

  it("still shows pending when the response carries a link", async () => {
    serve({
      statuses: [{ localKycStatus: "NOT_SUBMITTED" }],
      submit: { kycUrl: "https://example.test/kyc", attemptId: "a1" },
    });

    await startFromPanel(/Iniciar verificação da conta/);

    expect(await screen.findByText("Verificação pendente")).toBeTruthy();
    expect(statusReads()).toBe(1);
  });
});

describe("KYC flow never shows the API message", () => {
  const apiError = () => new ApiError(503, RAW);
  const rawText = () => screen.queryByText(/PAYMENT_PROVIDER/);

  it("verification panel: submit error", async () => {
    serve({ statuses: [{ localKycStatus: "NOT_SUBMITTED" }], submit: apiError() });

    await startFromPanel(/Iniciar verificação da conta/);

    expect(await screen.findByText("Não foi possível iniciar a verificação.")).toBeTruthy();
    expect(rawText()).toBeNull();
  });

  it("verification panel: status load error", async () => {
    serve({ statuses: [apiError()] });

    render(<VerificationPanel />);

    expect(
      await screen.findByText("Não foi possível carregar o status da verificação."),
    ).toBeTruthy();
    expect(rawText()).toBeNull();
  });

  it("return page: status load error", async () => {
    serve({ statuses: [apiError()] });

    render(<KycRetornoPage />);

    expect(
      await screen.findByText("Não foi possível carregar o status da verificação."),
    ).toBeTruthy();
    expect(rawText()).toBeNull();
  });

  it("e-mail confirmed screen: submit error", async () => {
    serve({ statuses: [], submit: apiError() });

    render(<VerifyEmailView />);
    fireEvent.click(await screen.findByRole("button", { name: /Iniciar verificação/ }));

    expect(
      await screen.findByText("Não foi possível iniciar a verificação da conta."),
    ).toBeTruthy();
    expect(rawText()).toBeNull();
  });
});

describe("Return page polling", () => {
  const PENDING = { localKycStatus: "PENDING" };
  const UNDER_REVIEW = { localKycStatus: "UNDER_REVIEW" };
  const STEP = 15_000;
  const STEPS_IN_30_MIN = 120;

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  /** One `act` per step, so React commits (and schedules the next read) in between. */
  const advanceSteps = async (steps: number) => {
    for (let i = 0; i < steps; i++) await advance(STEP);
  };
  const open = async () => {
    const view = render(<KycRetornoPage />);
    await advance(0);
    return view;
  };

  it("reads the status once when the page opens", async () => {
    serve({ statuses: [PENDING] });

    await open();

    expect(statusReads()).toBe(1);
    expect(screen.getByText("Verificação pendente")).toBeTruthy();
  });

  it.each([
    ["pending", PENDING],
    ["under review", UNDER_REVIEW],
  ])("re-reads every 15 s while %s", async (_label, status) => {
    serve({ statuses: [status] });
    await open();

    await advance(STEP - 1);
    expect(statusReads()).toBe(1);
    await advance(1);
    expect(statusReads()).toBe(2);
    await advance(STEP - 1);
    expect(statusReads()).toBe(2);
    await advance(1);
    expect(statusReads()).toBe(3);
  });

  it.each([
    ["approved", "APPROVED", "Identidade aprovada"],
    ["rejected", "REJECTED", "Verificação não aprovada"],
  ])("stops once %s", async (_label, localKycStatus, title) => {
    serve({ statuses: [PENDING, PENDING, { localKycStatus }] });
    await open();

    await advanceSteps(2);
    expect(screen.getByText(title)).toBeTruthy();
    expect(statusReads()).toBe(3);

    await advanceSteps(5);
    expect(statusReads()).toBe(3);
  });

  it("stops after 30 minutes, even if the status alternates meanwhile", async () => {
    serve({
      statuses: Array.from({ length: 400 }, (_, i) => (i % 2 ? UNDER_REVIEW : PENDING)),
    });
    await open();

    await advanceSteps(STEPS_IN_30_MIN);
    expect(statusReads()).toBe(1 + STEPS_IN_30_MIN);

    await advanceSteps(20);
    expect(statusReads()).toBe(1 + STEPS_IN_30_MIN);
  });

  it("stops when the page unmounts", async () => {
    serve({ statuses: [PENDING] });
    const { unmount } = await open();
    await advanceSteps(2);
    expect(statusReads()).toBe(3);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
    await advanceSteps(3);
    expect(statusReads()).toBe(3);
  });

  it("waits for a slow read to finish before scheduling the next one", async () => {
    let finishSlowRead: (value: unknown) => void = () => {};
    const slowRead = new Promise((done) => (finishSlowRead = done));
    const reads = [Promise.resolve(PENDING), slowRead];
    apiFetchMock.mockImplementation(() => reads.shift() ?? Promise.resolve(PENDING));
    await open();

    await advanceSteps(4);
    expect(statusReads()).toBe(2);

    await act(async () => finishSlowRead(PENDING));
    await advance(STEP - 1);
    expect(statusReads()).toBe(2);
    await advance(1);
    expect(statusReads()).toBe(3);
  });

  it("keeps polling after a read fails", async () => {
    serve({ statuses: [PENDING, new ApiError(503, RAW), { localKycStatus: "APPROVED" }] });
    await open();

    await advanceSteps(2);

    expect(screen.getByText("Identidade aprovada")).toBeTruthy();
  });

  describe("tab visibility", () => {
    let visibility: DocumentVisibilityState;
    beforeEach(() => {
      visibility = "visible";
      vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    });
    afterEach(() => vi.restoreAllMocks());

    const setVisibility = async (next: DocumentVisibilityState) => {
      visibility = next;
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
        await vi.advanceTimersByTimeAsync(0);
      });
    };

    it("asks for nothing while the tab is hidden", async () => {
      serve({ statuses: [PENDING] });
      await open();
      await advance(STEP / 2);

      await setVisibility("hidden");
      await advanceSteps(10);

      expect(statusReads()).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("reads at once when the tab is visible again, then every 15 s", async () => {
      serve({ statuses: [PENDING] });
      await open();
      await setVisibility("hidden");
      await advanceSteps(4);

      await setVisibility("visible");
      expect(statusReads()).toBe(2);
      await advance(STEP - 1);
      expect(statusReads()).toBe(2);
      await advance(1);
      expect(statusReads()).toBe(3);
    });

    it("stays paused when a read settles after the tab was hidden", async () => {
      let finishSlowRead: (value: unknown) => void = () => {};
      const reads = [new Promise((done) => (finishSlowRead = done))];
      apiFetchMock.mockImplementation(() => reads.shift() ?? Promise.resolve(PENDING));
      await open();
      await setVisibility("hidden");

      await act(async () => finishSlowRead(PENDING));
      await advanceSteps(4);
      expect(statusReads()).toBe(1);

      await setVisibility("visible");
      expect(statusReads()).toBe(2);
    });

    it("counts hidden time towards the 30 minutes", async () => {
      serve({ statuses: [PENDING] });
      await open();
      await setVisibility("hidden");
      await advanceSteps(STEPS_IN_30_MIN - 2);

      await setVisibility("visible");
      await advanceSteps(20);
      // The read on return plus the two that still fit before the limit.
      expect(statusReads()).toBe(4);
    });

    it("does not resume when the tab comes back after the 30 minutes", async () => {
      serve({ statuses: [PENDING] });
      await open();
      await setVisibility("hidden");
      await advanceSteps(STEPS_IN_30_MIN + 1);

      await setVisibility("visible");
      await advanceSteps(5);
      expect(statusReads()).toBe(1);
    });

    it("leaves no visibility listener behind on unmount", async () => {
      const added = vi.spyOn(document, "addEventListener");
      const removed = vi.spyOn(document, "removeEventListener");
      const listeners = (spy: typeof added | typeof removed) =>
        spy.mock.calls.filter(([type]) => type === "visibilitychange").map(([, fn]) => fn);
      serve({ statuses: [PENDING] });
      const { unmount } = await open();
      await advanceSteps(2);

      unmount();

      expect(listeners(added).length).toBeGreaterThan(0);
      expect(listeners(removed)).toEqual(listeners(added));
      await setVisibility("visible");
      expect(statusReads()).toBe(3);
    });
  });

  it("promises no deadline in the auto-update text", async () => {
    serve({ statuses: [UNDER_REVIEW] });
    await open();

    const text = screen.getByText(/Esta página atualiza automaticamente/).textContent;
    expect(text).not.toMatch(/segundo|minuto|aprova/i);
  });
});

describe("Signup form", () => {
  it("keeps showing the actionable API message", async () => {
    signupMock.mockRejectedValue(new ApiError(409, "CNPJ já cadastrado."));

    render(<RegisterForm />);
    const fill = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fill("Razão social", "Exportadora Exemplo Ltda");
    fill("CNPJ", "11.222.333/0001-81");
    fill("E-mail", "contato@exemplo.com");
    fill("Senha", "SenhaForte123");
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    expect(await screen.findByText("CNPJ já cadastrado.")).toBeTruthy();
  });
});

/**
 * Lines of code (strings, JSX text, templates, identifiers) with the isolated
 * acronym. Reads the tokens from the TypeScript parser, where comments are not
 * tokens, so a `//` inside a URL or in JSX text never hides what comes after it.
 */
function acronymLines(fileName: string, source: string): number[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isToken(node)) {
      const match = /\bKYB\b/.exec(node.getText(file));
      if (match) {
        const position = node.getStart(file) + match.index;
        lines.push(file.getLineAndCharacterOfPosition(position).line + 1);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}

describe("KYC copy", () => {
  it.each([
    ["JSX text", "const a = <p>Status do KYB</p>;"],
    ["JSX text after //", "const a = <p>https://exemplo.test KYB</p>;"],
    ["JSX attribute", 'const a = <p title="Seu KYB" />;'],
    ["string after a URL", 'const a = ["https://exemplo.test", "KYB pendente"];'],
    ["template", "const a = `Olá ${nome}, KYB pendente`;"],
  ])("the scan finds the acronym in %s", (_label, source) => {
    expect(acronymLines("sample.tsx", source)).toEqual([1]);
  });

  it.each([
    ["line comment", "const a = 1; // KYB"],
    ["block comment", "/** KYB */ const a = { /* KYB */ };"],
    ["JSX comment", "const a = <p>{/* KYB */}</p>;"],
    ["error code and lowercase", 'const a = ["KYB_APPROVED", "kyb"];'],
  ])("the scan ignores the acronym in %s", (_label, source) => {
    expect(acronymLines("sample.tsx", source)).toEqual([]);
  });

  it("no source file shows the acronym to the client", { timeout: 60_000 }, () => {
    const files = ["src/app", "src/components", "src/lib"].flatMap((dir) =>
      readdirSync(resolve(process.cwd(), dir), { recursive: true, encoding: "utf8" })
        .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
        .map((name) => join(dir, name)),
    );
    expect(files.length).toBeGreaterThan(100);

    const found = files.flatMap((file) =>
      acronymLines(file, readFileSync(resolve(process.cwd(), file), "utf8")).map(
        (line) => `${file}:${line}`,
      ),
    );
    expect(found).toEqual([]);
  });
});
