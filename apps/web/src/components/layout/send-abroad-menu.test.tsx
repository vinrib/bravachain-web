// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";

let flags: Record<string, boolean>;
vi.mock("@/lib/feature-flags", () => ({
  get featureFlags() {
    return flags;
  },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/hooks", () => ({
  useBalance: () => ({ data: null, loading: true, error: null, reload: vi.fn() }),
  useMe: () => ({ data: null, loading: true, error: null, reload: vi.fn() }),
  useKycState: () => ({ data: null, loading: true, error: null, reload: vi.fn() }),
  useIsAdmin: () => false,
  useLogout: () => ({ signingOut: false, handleLogout: vi.fn() }),
}));

async function hrefs(f: Record<string, boolean>) {
  flags = f;
  vi.resetModules();
  const { navItems } = await import("./nav-items");
  const { QuickActionsSheet } = await import("@/components/dashboard/quick-actions-sheet");
  const { WelcomeBalanceCard } = await import("@/components/dashboard/welcome-balance-card");
  const { WelcomeHeroMobile } = await import("@/components/dashboard/welcome-hero-mobile");
  const linksOf = (node: React.ReactNode) => {
    render(
      <NextIntlClientProvider locale="pt" messages={pt}>
        {node}
      </NextIntlClientProvider>,
    );
    const found = screen
      .queryAllByRole("link")
      .map((link) => link.getAttribute("href"))
      .filter((href) => href?.startsWith("/enviar"));
    cleanup();
    return found;
  };
  return {
    menu: navItems.filter(({ label }) => label === "Enviar").map(({ href }) => href),
    quick: linksOf(<QuickActionsSheet open onClose={() => {}} />),
    balance: linksOf(<WelcomeBalanceCard />),
    hero: linksOf(<WelcomeHeroMobile />),
  };
}

afterEach(cleanup);

describe("where 'Enviar' leads", () => {
  it.each([
    ["both off", {}, []],
    ["only the old one on", { enviar: true }, ["/enviar"]],
    ["only the new one on", { enviarExterior: true }, ["/enviar-exterior"]],
    ["both on", { enviar: true, enviarExterior: true }, ["/enviar-exterior"]],
  ])("with %s", async (_name, on, expected) => {
    expect(await hrefs(on)).toEqual({
      menu: expected,
      quick: expected,
      balance: expected,
      hero: expected,
    });
  });
});
