// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import ptMessages from "@/locales/pt.json";

let flags: Record<string, boolean> = {};
vi.mock("@/lib/feature-flags", () => ({
  get featureFlags() {
    return flags;
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

vi.mock("@/lib/hooks", () => ({
  useMe: () => ({
    data: { name: "ACME LTDA", email: "acme@empresa.com" },
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useIsAdmin: () => false,
  useLogout: () => ({ signingOut: false, handleLogout: vi.fn() }),
}));

const getAccountsMock = vi.fn();
const getInstructionsMock = vi.fn();
const getStatusMock = vi.fn();
const listReceivePurposeCodesMock = vi.fn();
const getPurposeCodeCatalogMock = vi.fn();

vi.mock("@/lib/receive/api", () => ({
  getAccounts: (...args: unknown[]) => getAccountsMock(...args),
  getInstructions: (...args: unknown[]) => getInstructionsMock(...args),
  getStatus: (...args: unknown[]) => getStatusMock(...args),
  listReceivePurposeCodes: (...args: unknown[]) =>
    listReceivePurposeCodesMock(...args),
  getPurposeCodeCatalog: (...args: unknown[]) =>
    getPurposeCodeCatalogMock(...args),
  informReceivePurposeCode: vi.fn(),
}));

beforeEach(() => {
  flags = { recebimentos: true, finalidadeRecebimento: false };
  getAccountsMock.mockReset();
  getInstructionsMock.mockReset();
  getStatusMock.mockReset();
  listReceivePurposeCodesMock.mockReset();
  getPurposeCodeCatalogMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.resetModules();
});

describe("Flag-off regression (NEXT_PUBLIC_FEATURE_FINALIDADE_RECEBIMENTO=false)", () => {
  it("keeps /instrucoes-de-recebimento identical to main with zero finalidade shortcut or calls", async () => {
    getAccountsMock.mockResolvedValue({
      accounts: [
        {
          currency: "USD",
          bankName: "Community Federal Savings Bank",
          beneficiaryName: "ACME LTDA",
          accountNumber: "1234567890",
          routingNumber: "084106768",
          swift: "CMFGUS33",
          reference: "BRAVA-REF-001",
          confirmedAt: "2026-10-01T00:00:00.000Z",
        },
      ],
      pendingCurrencies: [],
    });

    const { default: InstrucoesPage } = await import(
      "@/app/(dashboard)/instrucoes-de-recebimento/page"
    );

    render(
      <NextIntlClientProvider locale="pt" messages={ptMessages}>
        <InstrucoesPage />
      </NextIntlClientProvider>,
    );

    await screen.findByTestId("track-payments-link");
    expect(screen.queryByTestId("receive-purpose-codes-link")).toBeNull();
    expect(screen.queryByText(/finalidade dos recebimentos/i)).toBeNull();
    expect(listReceivePurposeCodesMock).not.toHaveBeenCalled();
  });

  it("keeps ReceiveDetail identical to main even when status includes purposeCode AWAITING or INFORMED", async () => {
    getInstructionsMock.mockResolvedValue({
      type: "BANK_TRANSFER",
      method: "USD_WIRE",
      methodLabel: "Wire Transfer",
      ticketId: "tck-12345678",
      amount: 10000,
      currency: "USD",
      bankDetails: {
        bankName: "Lead Bank",
        routingNumber: "084106768",
        accountNumber: "9800123456",
        swiftCode: "LEADUS33",
        beneficiaryName: "ACME LTDA",
        wireMemo: "REF-123",
      },
      instructions: ["Envie via Wire USD."],
      warning: null,
    });
    getStatusMock.mockResolvedValue({
      ticketId: "tck-12345678",
      method: "USD_WIRE",
      status: "DEPOSIT_CONFIRMED",
      purposeCode: {
        status: "AWAITING",
        code: null,
        description: null,
        band: "UP_TO_50K",
        informedAt: null,
      },
    });

    const { ReceiveDetail } = await import("./receive-detail");

    render(<ReceiveDetail ticketId="tck-12345678" />);

    await screen.findByText("Lead Bank");
    expect(screen.queryByText(/finalidade da operação/i)).toBeNull();
    expect(
      screen.queryByRole("button", { name: /informar finalidade/i }),
    ).toBeNull();
    expect(getPurposeCodeCatalogMock).not.toHaveBeenCalled();
    expect(listReceivePurposeCodesMock).not.toHaveBeenCalled();
  });

  it("keeps navItems and Sidebar identical to main with zero Recebimentos entry, badge, or API fetch", async () => {
    vi.resetModules();
    const { navItems } = await import("@/components/layout/nav-items");
    expect(
      navItems.some((i) => i.href === "/recebimentos/finalidade"),
    ).toBe(false);
    expect(navItems.some((i) => i.label === "Recebimentos")).toBe(false);

    const { Sidebar } = await import("@/components/layout/sidebar");
    render(
      <NextIntlClientProvider locale="pt" messages={ptMessages}>
        <Sidebar />
      </NextIntlClientProvider>,
    );

    expect(screen.queryByRole("link", { name: /recebimentos/i })).toBeNull();
    expect(screen.queryByTestId("sidebar-purpose-pending-badge")).toBeNull();
    expect(listReceivePurposeCodesMock).not.toHaveBeenCalled();
  });
});

describe("Sidebar 'Recebimentos' menu item & AWAITING pending badge when flag is ON", () => {
  it("shows 'Recebimentos' with badge from API AWAITING total and refetches on update event", async () => {
    flags = { recebimentos: true, finalidadeRecebimento: true };
    listReceivePurposeCodesMock
      .mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, limit: 1, total: 3, totalPages: 3 },
      })
      .mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, limit: 1, total: 0, totalPages: 0 },
      });

    vi.resetModules();
    const { Sidebar } = await import("@/components/layout/sidebar");
    const { notifyPurposeCodesUpdated } = await import(
      "@/lib/receive/use-purpose-pending-count"
    );

    render(
      <NextIntlClientProvider locale="pt" messages={ptMessages}>
        <Sidebar />
      </NextIntlClientProvider>,
    );

    const link = screen.getByRole("link", { name: /recebimentos/i });
    expect(link.getAttribute("href")).toBe("/recebimentos/finalidade");

    const badge = await screen.findByTestId("sidebar-purpose-pending-badge");
    expect(badge.textContent).toBe("3");
    expect(listReceivePurposeCodesMock).toHaveBeenCalledWith({
      purposeCodeStatus: "AWAITING",
      page: 1,
      limit: 1,
    });

    // After mutation, event triggers server refetch; badge disappears when total === 0
    act(() => {
      notifyPurposeCodesUpdated();
    });

    await waitFor(() => {
      expect(listReceivePurposeCodesMock).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId("sidebar-purpose-pending-badge")).toBeNull();
    });
  });
});
