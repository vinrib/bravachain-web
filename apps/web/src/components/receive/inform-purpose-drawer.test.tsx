// @vitest-environment jsdom
import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
  within,
} from "@testing-library/react";
import { ApiError } from "@/lib/client-api";
import type {
  PurposeCodeCatalogResponse,
  ReceivePurposeCodeItem,
} from "@/lib/receive/types";

const getPurposeCodeCatalogMock = vi.fn();
const informReceivePurposeCodeMock = vi.fn();

vi.mock("@/lib/receive/api", () => ({
  getPurposeCodeCatalog: (...args: unknown[]) =>
    getPurposeCodeCatalogMock(...args),
  informReceivePurposeCode: (...args: unknown[]) =>
    informReceivePurposeCodeMock(...args),
}));

import { InformPurposeDrawer } from "./inform-purpose-drawer";

const ITEM_1: ReceivePurposeCodeItem = {
  ticketId: "tck-1000-aa11bb22",
  currency: "USD",
  usdAmount: 18500,
  createdAt: "2026-12-03T10:00:00.000Z",
  purposeCode: {
    status: "AWAITING",
    code: null,
    description: null,
    band: "UP_TO_50K",
    informedAt: null,
  },
};

const ITEM_2: ReceivePurposeCodeItem = {
  ticketId: "tck-1000-cc33dd44",
  currency: "EUR",
  usdAmount: 61000,
  createdAt: "2026-12-04T14:30:00.000Z",
  purposeCode: {
    status: "AWAITING",
    code: null,
    description: null,
    band: "ABOVE_50K",
    informedAt: null,
  },
};

const CATALOG_FIXTURE: PurposeCodeCatalogResponse = {
  purposeCodes: [
    {
      code: "12995",
      group: { pt: "Comércio exterior", en: "Foreign trade" },
      description: {
        pt: "Compra ou venda de mercadoria",
        en: "Purchase or sale of goods",
      },
      bands: ["UP_TO_50K"],
    },
    {
      code: "46002",
      group: { pt: "Serviços", en: "Services" },
      description: {
        pt: "Serviço de computação e informação",
        en: "Computer services",
      },
      bands: ["UP_TO_50K"],
    },
  ],
};

beforeEach(() => {
  getPurposeCodeCatalogMock.mockReset();
  informReceivePurposeCodeMock.mockReset();
  getPurposeCodeCatalogMock.mockResolvedValue(CATALOG_FIXTURE);
});

afterEach(() => {
  cleanup();
});

async function selectCodeAndConfirm(dialog: HTMLElement, codePattern: RegExp) {
  await waitFor(() => {
    expect(within(dialog).getByRole("combobox")).toBeTruthy();
  });
  fireEvent.click(within(dialog).getByRole("combobox"));
  fireEvent.click(within(dialog).getByRole("option", { name: codePattern }));
  const checkbox = within(dialog).getByRole("checkbox") as HTMLInputElement;
  if (!checkbox.checked) {
    fireEvent.click(checkbox);
  }
}

describe("InformPurposeDrawer", () => {
  it("submits successfully, triggers snapshot refetch, and advances to the next pending item", async () => {
    const onSubmittedSuccess = vi.fn().mockResolvedValue(undefined);
    const onSelectNext = vi.fn();

    informReceivePurposeCodeMock.mockResolvedValue({
      ticketId: ITEM_1.ticketId,
      status: "INFORMED",
      purposeCode: {
        status: "INFORMED",
        code: "12995",
        description: "Compra ou venda de mercadoria",
        band: "UP_TO_50K",
        informedAt: "2026-12-09T20:00:00.000Z",
      },
      ticket: {},
    });

    render(
      <InformPurposeDrawer
        item={ITEM_1}
        sequence={{ current: 1, total: 2 }}
        nextPendingItem={ITEM_2}
        onClose={vi.fn()}
        onSelectNext={onSelectNext}
        onSubmittedSuccess={onSubmittedSuccess}
        onConflictDetected={vi.fn().mockResolvedValue(undefined)}
        onKybRequired={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Operação 1 de 2")).toBeTruthy();

    await selectCodeAndConfirm(dialog, /12995/);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    await waitFor(() => {
      expect(onSubmittedSuccess).toHaveBeenCalledTimes(1);
    });

    const nextBtn = within(dialog).getByRole("button", {
      name: /informar a próxima \(2 de 2\)/i,
    });
    fireEvent.click(nextBtn);
    expect(onSelectNext).toHaveBeenCalledWith(ITEM_2);
  });

  it("handles 400 invalid code from Avenia with aria-invalid + aria-describedby", async () => {
    informReceivePurposeCodeMock.mockRejectedValue(
      new ApiError(400, "Código inválido", "PURPOSE_CODE_INVALID"),
    );

    render(
      <InformPurposeDrawer
        item={ITEM_1}
        sequence={{ current: 1, total: 1 }}
        nextPendingItem={null}
        onClose={vi.fn()}
        onSelectNext={vi.fn()}
        onSubmittedSuccess={vi.fn().mockResolvedValue(undefined)}
        onConflictDetected={vi.fn().mockResolvedValue(undefined)}
        onKybRequired={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog");
    await selectCodeAndConfirm(dialog, /12995/);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toMatch(/Avenia não aceitou/i);
    const combobox = within(dialog).getByRole("combobox");
    expect(combobox.getAttribute("aria-invalid")).toBe("true");
    expect(combobox.getAttribute("aria-describedby")).toBe(alert.id);
  });

  it("handles 404 operation not found and allows returning to the list", async () => {
    const onClose = vi.fn();
    informReceivePurposeCodeMock.mockRejectedValue(
      new ApiError(404, "Operação não encontrada.", "TICKET_NOT_FOUND"),
    );

    render(
      <InformPurposeDrawer
        item={ITEM_1}
        sequence={{ current: 1, total: 1 }}
        nextPendingItem={null}
        onClose={onClose}
        onSelectNext={vi.fn()}
        onSubmittedSuccess={vi.fn().mockResolvedValue(undefined)}
        onConflictDetected={vi.fn().mockResolvedValue(undefined)}
        onKybRequired={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog");
    await selectCodeAndConfirm(dialog, /12995/);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toMatch(/operação não encontrada/i);

    fireEvent.click(
      within(dialog).getByRole("button", { name: /voltar para recebimentos/i }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("handles 409 conflict with Avenia message and triggers refetch", async () => {
    const onConflictDetected = vi.fn().mockResolvedValue(undefined);
    informReceivePurposeCodeMock.mockRejectedValue(
      new ApiError(409, "Conflito", "PURPOSE_CODE_CONFLICT"),
    );

    render(
      <InformPurposeDrawer
        item={ITEM_1}
        sequence={{ current: 1, total: 1 }}
        nextPendingItem={null}
        onClose={vi.fn()}
        onSelectNext={vi.fn()}
        onSubmittedSuccess={vi.fn().mockResolvedValue(undefined)}
        onConflictDetected={onConflictDetected}
        onKybRequired={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog");
    await selectCodeAndConfirm(dialog, /12995/);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toMatch(
      /Avenia já tem um código de finalidade diferente informado/i,
    );
    expect(onConflictDetected).toHaveBeenCalledTimes(1);
  });

  it("handles 403 KYB on PATCH submission by triggering KYB handoff and closing", async () => {
    const onKybRequired = vi.fn();
    const onClose = vi.fn();
    informReceivePurposeCodeMock.mockRejectedValue(
      new ApiError(403, "Sua conta está em análise.", "KYB_PENDING"),
    );

    render(
      <InformPurposeDrawer
        item={ITEM_1}
        sequence={{ current: 1, total: 1 }}
        nextPendingItem={null}
        onClose={onClose}
        onSelectNext={vi.fn()}
        onSubmittedSuccess={vi.fn().mockResolvedValue(undefined)}
        onConflictDetected={vi.fn().mockResolvedValue(undefined)}
        onKybRequired={onKybRequired}
      />,
    );

    const dialog = screen.getByRole("dialog");
    await selectCodeAndConfirm(dialog, /12995/);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    await waitFor(() => {
      expect(onKybRequired).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("handles 503 with same Idempotency-Key on retry and new key after editing the code", async () => {
    informReceivePurposeCodeMock
      .mockRejectedValueOnce(new ApiError(503, "Indisponível"))
      .mockRejectedValueOnce(new ApiError(503, "Indisponível"))
      .mockResolvedValueOnce({
        ticketId: ITEM_1.ticketId,
        status: "INFORMED",
        purposeCode: {
          status: "INFORMED",
          code: "46002",
          description: "Serviço de computação e informação",
          band: "UP_TO_50K",
          informedAt: "2026-12-09T20:00:00.000Z",
        },
        ticket: {},
      });

    render(
      <InformPurposeDrawer
        item={ITEM_1}
        sequence={{ current: 1, total: 1 }}
        nextPendingItem={null}
        onClose={vi.fn()}
        onSelectNext={vi.fn()}
        onSubmittedSuccess={vi.fn().mockResolvedValue(undefined)}
        onConflictDetected={vi.fn().mockResolvedValue(undefined)}
        onKybRequired={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog");
    await selectCodeAndConfirm(dialog, /12995/);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    // 503 shown -> retry reuses exact same key
    const retryBtn = await within(dialog).findByRole("button", {
      name: /tentar novamente/i,
    });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(informReceivePurposeCodeMock).toHaveBeenCalledTimes(2);
    });
    const firstKey = informReceivePurposeCodeMock.mock.calls[0]?.[2];
    const retryKey = informReceivePurposeCodeMock.mock.calls[1]?.[2];
    expect(firstKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(retryKey).toBe(firstKey);

    // Edit selection to 46002 -> generates a brand-new Idempotency-Key
    fireEvent.click(
      within(dialog).getByRole("button", { name: /alterar código/i }),
    );
    await selectCodeAndConfirm(dialog, /46002/);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    await waitFor(() => {
      expect(informReceivePurposeCodeMock).toHaveBeenCalledTimes(3);
    });
    const editedKey = informReceivePurposeCodeMock.mock.calls[2]?.[2];
    expect(editedKey).toBeTruthy();
    expect(editedKey).not.toBe(firstKey);
  });

  it("disables submit button while submitting and prevents double submission", async () => {
    let resolvePatch: ((value: unknown) => void) | undefined;
    informReceivePurposeCodeMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePatch = resolve;
        }),
    );

    render(
      <InformPurposeDrawer
        item={ITEM_1}
        sequence={{ current: 1, total: 1 }}
        nextPendingItem={null}
        onClose={vi.fn()}
        onSelectNext={vi.fn()}
        onSubmittedSuccess={vi.fn().mockResolvedValue(undefined)}
        onConflictDetected={vi.fn().mockResolvedValue(undefined)}
        onKybRequired={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog");
    await selectCodeAndConfirm(dialog, /12995/);

    const submitBtn = within(dialog).getByRole("button", {
      name: "Informar finalidade",
    }) as HTMLButtonElement;

    // Rapid double click
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const sendingBtn = within(dialog).getByRole("button", {
        name: /enviando/i,
      }) as HTMLButtonElement;
      expect(sendingBtn.disabled).toBe(true);
    });

    // Click again while disabled — still only 1 PATCH issued
    fireEvent.click(within(dialog).getByRole("button", { name: /enviando/i }));
    expect(informReceivePurposeCodeMock).toHaveBeenCalledTimes(1);

    resolvePatch?.({
      ticketId: ITEM_1.ticketId,
      status: "INFORMED",
      purposeCode: {
        status: "INFORMED",
        code: "12995",
        description: "Compra ou venda de mercadoria",
        band: "UP_TO_50K",
        informedAt: "2026-12-09T20:00:00.000Z",
      },
      ticket: {},
    });

    await within(dialog).findByText(/finalidade informada/i);
  });

  it("closes on Escape and restores focus to the trigger button", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Abrir finalidade
          </button>
          <InformPurposeDrawer
            item={open ? ITEM_1 : null}
            sequence={{ current: 1, total: 1 }}
            nextPendingItem={null}
            onClose={() => setOpen(false)}
            onSelectNext={vi.fn()}
            onSubmittedSuccess={vi.fn().mockResolvedValue(undefined)}
            onConflictDetected={vi.fn().mockResolvedValue(undefined)}
            onKybRequired={vi.fn()}
          />
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Abrir finalidade" });
    trigger.focus();
    fireEvent.click(trigger);

    expect(await screen.findByRole("dialog")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });
  });
});
