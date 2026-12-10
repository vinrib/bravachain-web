// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

const notFoundMock = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

vi.mock("next/navigation", () => ({
  notFound: () => notFoundMock(),
}));

let flags: Record<string, boolean> = {};
vi.mock("@/lib/feature-flags", () => ({
  get featureFlags() {
    return flags;
  },
}));

afterEach(() => {
  cleanup();
  notFoundMock.mockClear();
  flags = {};
  vi.resetModules();
});

describe("/recebimentos/finalidade feature-flag gating", () => {
  it("calls notFound() in layout and page when NEXT_PUBLIC_FEATURE_FINALIDADE_RECEBIMENTO is off", async () => {
    flags = { recebimentos: true, finalidadeRecebimento: false };
    const { default: Layout } = await import("./layout");
    const { default: Page } = await import("./page");

    expect(() => Layout({ children: null })).toThrow("NEXT_NOT_FOUND");
    expect(() => Page()).toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(2);
  });

  it("allows rendering layout and page when NEXT_PUBLIC_FEATURE_FINALIDADE_RECEBIMENTO is on", async () => {
    flags = { recebimentos: true, finalidadeRecebimento: true };
    const { default: Layout } = await import("./layout");
    const { default: Page } = await import("./page");

    expect(() => Layout({ children: null })).not.toThrow();
    expect(() => Page()).not.toThrow();
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it("omits /recebimentos/finalidade from navItems when flag is off and includes it when on", async () => {
    flags = { recebimentos: true, finalidadeRecebimento: false };
    vi.resetModules();
    const offMod = await import("@/components/layout/nav-items");
    expect(
      offMod.navItems.some((item) => item.href === "/recebimentos/finalidade"),
    ).toBe(false);

    flags = { recebimentos: true, finalidadeRecebimento: true };
    vi.resetModules();
    const onMod = await import("@/components/layout/nav-items");
    expect(
      onMod.navItems.some((item) => item.href === "/recebimentos/finalidade"),
    ).toBe(true);
  });
});
