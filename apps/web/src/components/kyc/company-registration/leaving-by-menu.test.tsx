// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import { ApiError } from "@/lib/client-api";
import {
  completenessBody,
  dossierBody,
  personBody,
  submissionBody,
} from "@/lib/onboarding/dossier.fixtures";
import type { RegistrationStep } from "@/lib/onboarding/registration-steps";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/configuracoes/verificacao/empresa",
}));

/** What the links did by themselves, without the router of Next.js. */
const followed = vi.fn();
vi.mock("next/link", () => ({
  default: ({
    href,
    onNavigate,
    onClick,
    children,
    ...rest
  }: React.ComponentProps<"a"> & {
    href: string;
    onNavigate?: (event: { preventDefault: () => void }) => void;
  }) => (
    <a
      {...rest}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
        let held = false;
        onNavigate?.({ preventDefault: () => (held = true) });
        if (!held) followed(href);
      }}
    >
      {children}
    </a>
  ),
}));

const flags = vi.hoisted(() => ({ cadastroEmpresa: true }));
vi.mock("@/lib/feature-flags", () => ({ featureFlags: flags }));

const handleLogout = vi.fn();
vi.mock("@/lib/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks")>()),
  useMe: () => ({ data: null, loading: false, error: null, reload: vi.fn() }),
  useIsAdmin: () => true,
  useLogout: () => ({ signingOut: false, handleLogout }),
}));

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

import { BottomNav } from "@/components/layout/bottom-nav";
import { Sidebar } from "@/components/layout/sidebar";
import { CompanyRegistration } from "./company-registration";

const DOSSIER = "/v1/onboarding/dossier";
const RAW = "PrismaClientKnownRequestError SEGREDO";

let situacao: string;
let failing: Error | null;
let writes: string[];

const settle = () => act(() => vi.advanceTimersByTimeAsync(1000));
const page = (step: RegistrationStep) => (
  <NextIntlClientProvider locale="pt" messages={pt}>
    <Sidebar />
    <CompanyRegistration step={step} />
    <BottomNav />
  </NextIntlClientProvider>
);
async function show(step: RegistrationStep) {
  const view = render(page(step));
  await settle();
  return {
    ...view,
    go: async (next: RegistrationStep) => {
      view.rerender(page(next));
      await settle();
    },
  };
}

const field = (name: string) =>
  screen.getByLabelText(name, { selector: "input, select, textarea" }) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name });
const click = async (name: string) => {
  fireEvent.click(button(name));
  await settle();
};
const sidebar = () => within(screen.getByRole("complementary"));
const menu = async (name: string) => {
  fireEvent.click(sidebar().getByRole("link", { name }));
  await settle();
};
const alertText = () => screen.queryByRole("alert")?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-28T15:00:00Z") });
  vi.clearAllMocks();
  situacao = "nao_enviado";
  failing = null;
  writes = [];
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
    if (path === `${DOSSIER}/submission`) return submissionBody(situacao);
    if (path === `${DOSSIER}/completeness`) return completenessBody();
    if (init?.method && init.method !== "GET") {
      writes.push(`${init.method} ${path}`);
      if (failing) throw failing;
    }
    return { ...dossierBody(), pessoas: [personBody()], documentosEmpresa: [], lockedFields: [] };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("leaving the registration by the menu", () => {
  it("goes at once, without a warning, when there is nothing to lose", async () => {
    await show("empresa");
    await menu("Início");
    expect(followed).toHaveBeenCalledExactlyOnceWith("/");
    expect(router.push).not.toHaveBeenCalled();
    expect(alertText()).toBeNull();
  });

  it("saves what can be saved, and goes without a warning", async () => {
    await show("empresa");
    type("Cidade", "Rio Branco");
    fireEvent.click(sidebar().getByRole("link", { name: "Início" }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(writes).toEqual([`PUT ${DOSSIER}/company`]);
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/");
    expect(followed).not.toHaveBeenCalled();
    expect(alertText()).toBeNull();
  });

  it("warns about a field that cannot be saved, to correct it or leave anyway", async () => {
    await show("empresa");
    type("CNPJ", "11.222");
    await menu("Início");
    expect(followed).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(alertText()).toContain("Um campo não foi salvo porque está incompleto");
    // The menu is far from it.
    expect(screen.getByRole("alert").contains(document.activeElement)).toBe(true);
    await click("Corrigir");
    expect(document.activeElement).toBe(field("CNPJ"));
    expect(field("CNPJ").value).toBe("11.222");
    expect(alertText()).toBeNull();
    await menu("Início");
    await click("Sair assim mesmo");
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("warns about a field of another step, and leads to it", async () => {
    const view = await show("empresa");
    type("CNPJ", "11.222");
    await view.go("atividade");
    await menu("Configurações");
    expect(alertText()).toContain("Um campo não foi salvo porque está incompleto");
    await click("Corrigir");
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/configuracoes/verificacao/empresa?etapa=empresa",
    );
  });

  it("warns about a person that was not saved", async () => {
    await show("socios");
    await click("Editar Ana Ribeiro");
    type("CPF", "123");
    await menu("Início");
    expect(router.push).not.toHaveBeenCalled();
    expect(alertText()).toContain("A pessoa em edição não foi salva");
    await click("Sair assim mesmo");
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("does not hold who only opened a person", async () => {
    await show("socios");
    await click("Editar Ana Ribeiro");
    await menu("Início");
    expect(followed).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("lets try again or leave when the save fails, in a field or in a person", async () => {
    const view = await show("empresa");
    failing = new ApiError(500, RAW);
    type("Cidade", "Rio Branco");
    await menu("Início");
    expect(router.push).not.toHaveBeenCalled();
    expect(alertText()).toContain("Não foi possível salvar.");
    expect(document.body.textContent).not.toContain("SEGREDO");
    failing = null;
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Tentar de novo" }));
    await settle();
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/");

    router.push.mockClear();
    await view.go("socios");
    await click("Editar Ana Ribeiro");
    failing = new ApiError(500, RAW);
    type("CPF", "529.982.247-25");
    await menu("Início");
    expect(router.push).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("A pessoa em edição não foi salva");
    await click("Sair assim mesmo");
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("warns in the bar and in the actions of the phone too", async () => {
    await show("empresa");
    type("CNPJ", "11.222");
    const bar = within(screen.getByRole("navigation", { name: "Navegação principal" }));
    fireEvent.click(bar.getByRole("link", { name: "Extrato" }));
    await settle();
    expect(alertText()).toContain("Um campo não foi salvo");
    await click("Corrigir");
    fireEvent.click(bar.getByRole("button", { name: pt.home.nav.openActions }));
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("link")[0]!);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(alertText()).toContain("Um campo não foi salvo");
    expect(followed).not.toHaveBeenCalled();
  });

  it("warns before signing out, which only happens when leaving anyway", async () => {
    await show("empresa");
    type("CNPJ", "11.222");
    fireEvent.click(sidebar().getByRole("button", { name: "Sair" }));
    await settle();
    expect(handleLogout).not.toHaveBeenCalled();
    await click("Sair assim mesmo");
    expect(handleLogout).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("holds nothing after the registration is gone", async () => {
    const view = await show("empresa");
    type("CNPJ", "11.222");
    view.rerender(
      <NextIntlClientProvider locale="pt" messages={pt}>
        <Sidebar />
      </NextIntlClientProvider>,
    );
    await menu("Início");
    expect(followed).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("never opens a dialog of the browser", async () => {
    const dialogs = (["alert", "confirm", "prompt"] as const).map((name) => {
      const spy = vi.fn();
      vi.stubGlobal(name, spy);
      return spy;
    });
    await show("empresa");
    type("CNPJ", "11.222");
    await menu("Início");
    await click("Sair assim mesmo");
    dialogs.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    vi.unstubAllGlobals();
  });
});
