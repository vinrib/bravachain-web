// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

const mockUseBalance = vi.fn();
vi.mock("@/lib/hooks", () => ({
  useBalance: () => mockUseBalance(),
}));

const mockCreatePixQrCode = vi.fn();
vi.mock("@/lib/deposit/api", () => ({
  createPixQrCode: (...args: unknown[]) => mockCreatePixQrCode(...args),
  getPixStatus: vi.fn(),
}));

const mockGetRecentDeposits = vi.fn();
vi.mock("@/lib/deposit/recent", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/deposit/recent")>();
  return {
    ...actual,
    getRecentDeposits: (...args: unknown[]) => mockGetRecentDeposits(...args),
  };
});

import DepositoPage from "./page";
import { DepositFlow } from "@/components/deposit/deposit-flow";
import {
  DEPOSIT_COPY,
  DEPOSIT_PAYER_OWNERSHIP_NOTICE,
} from "@/lib/deposit/copy";

beforeEach(() => {
  mockUseBalance.mockReturnValue({
    data: { available: 15200, currency: "BRL", accounts: [] },
    loading: false,
    error: null,
    reload: vi.fn(),
  });
  mockCreatePixQrCode.mockReset();
  mockGetRecentDeposits.mockResolvedValue([]);
});

afterEach(cleanup);

describe("Depósito screen", () => {
  it("(a) disables Gerar PIX when amount is empty, 0, negative or invalid, and enables for valid values", async () => {
    render(<DepositoPage />);

    const input = screen.getByLabelText(DEPOSIT_COPY.amountLabel);
    const submit = screen.getByRole("button", { name: DEPOSIT_COPY.submitCta });

    expect(submit).toHaveProperty("disabled", true);
    expect(submit.getAttribute("aria-disabled")).toBe("true");

    for (const invalid of ["0", "0,00", "-50", "abc", ""]) {
      fireEvent.change(input, { target: { value: invalid } });
      expect(submit).toHaveProperty("disabled", true);
      expect(submit.getAttribute("aria-disabled")).toBe("true");
    }

    // No artificial min/max limit: 0,01 and large amounts are both allowed.
    for (const valid of ["0,01", "500,00", "250000"]) {
      fireEvent.change(input, { target: { value: valid } });
      expect(submit).toHaveProperty("disabled", false);
      expect(submit.getAttribute("aria-disabled")).toBe("false");
    }

    await waitFor(() => expect(mockGetRecentDeposits).toHaveBeenCalled());
  });

  it("(b) clicking a preset chip fills the input without generating PIX", async () => {
    render(<DepositoPage />);

    const input = screen.getByLabelText(DEPOSIT_COPY.amountLabel) as HTMLInputElement;
    const chip500 = screen.getByRole("button", { name: "Preencher R$ 500,00" });
    const chip1000 = screen.getByRole("button", { name: "Preencher R$ 1.000,00" });
    const chip5000 = screen.getByRole("button", { name: "Preencher R$ 5.000,00" });

    fireEvent.click(chip500);
    expect(input.value).toBe("500,00");
    expect(chip500.getAttribute("aria-pressed")).toBe("true");
    expect(mockCreatePixQrCode).not.toHaveBeenCalled();

    fireEvent.click(chip1000);
    expect(input.value).toBe("1.000,00");
    expect(chip1000.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(chip5000);
    expect(input.value).toBe("5.000,00");
    expect(chip5000.getAttribute("aria-pressed")).toBe("true");
    expect(mockCreatePixQrCode).not.toHaveBeenCalled();

    await waitFor(() => expect(mockGetRecentDeposits).toHaveBeenCalled());
  });

  it("(d) ownership notice box is hidden by default and rendered only when configured", () => {
    expect(DEPOSIT_PAYER_OWNERSHIP_NOTICE).toBe("");

    const { unmount } = render(<DepositFlow />);
    expect(screen.queryByTestId("deposit-ownership-notice")).toBeNull();
    unmount();

    render(
      <DepositFlow ownershipNotice="Pagamentos devem partir de conta de mesma titularidade." />,
    );
    const notice = screen.getByTestId("deposit-ownership-notice");
    expect(notice.textContent).toContain(DEPOSIT_COPY.ownershipNoticeLabel);
    expect(notice.textContent).toContain("mesma titularidade");
  });

  it("shows dash (—) instead of fake 0,00 when balance fails to load", async () => {
    mockUseBalance.mockReturnValue({
      data: null,
      loading: false,
      error: "Erro de rede",
      reload: vi.fn(),
    });
    render(<DepositoPage />);
    expect(screen.getByTestId("deposit-current-balance").textContent).toBe("—");
    await waitFor(() => expect(mockGetRecentDeposits).toHaveBeenCalled());
  });

  it("links to existing routes /instrucoes-de-recebimento and /extrato", async () => {
    render(<DepositoPage />);
    const receiveLink = screen.getByRole("link", { name: DEPOSIT_COPY.subtitleLink });
    const statementLink = screen.getByRole("link", { name: DEPOSIT_COPY.recentViewStatement });
    expect(receiveLink.getAttribute("href")).toBe("/instrucoes-de-recebimento");
    expect(statementLink.getAttribute("href")).toBe("/extrato");
    await waitFor(() => expect(mockGetRecentDeposits).toHaveBeenCalled());
  });
});
