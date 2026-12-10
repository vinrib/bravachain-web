// @vitest-environment jsdom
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
  ReceivePurposeCodeListResponse,
} from "@/lib/receive/types";

const listReceivePurposeCodesMock = vi.fn();
const getPurposeCodeCatalogMock = vi.fn();
const informReceivePurposeCodeMock = vi.fn();

vi.mock("@/lib/receive/api", () => ({
  listReceivePurposeCodes: (...args: unknown[]) =>
    listReceivePurposeCodesMock(...args),
  getPurposeCodeCatalog: (...args: unknown[]) =>
    getPurposeCodeCatalogMock(...args),
  informReceivePurposeCode: (...args: unknown[]) =>
    informReceivePurposeCodeMock(...args),
}));

import { PurposeCodesView } from "./purpose-codes-view";

const AWAITING_ITEM_1: ReceivePurposeCodeItem = {
  ticketId: "tck-9910-8841c4d9",
  currency: "USD",
  usdAmount: 38400,
  createdAt: "2026-12-04T14:22:00.000Z",
  purposeCode: {
    status: "AWAITING",
    code: null,
    description: null,
    band: "UP_TO_50K",
    informedAt: null,
  },
};

const AWAITING_ITEM_2: ReceivePurposeCodeItem = {
  ticketId: "tck-9910-8839a1b2",
  currency: "EUR",
  usdAmount: 54200,
  createdAt: "2026-12-03T10:08:00.000Z",
  purposeCode: {
    status: "AWAITING",
    code: null,
    description: null,
    band: "ABOVE_50K",
    informedAt: null,
  },
};

const INFORMED_ITEM: ReceivePurposeCodeItem = {
  ticketId: "tck-9910-8834e7f0",
  currency: "USD",
  usdAmount: 24900,
  createdAt: "2026-12-01T16:45:00.000Z",
  purposeCode: {
    status: "INFORMED",
    code: "12995",
    description: "Compra ou venda de mercadoria",
    band: "UP_TO_50K",
    informedAt: "2026-12-02T11:30:00.000Z",
  },
};

const NOT_APPLICABLE_ITEM: ReceivePurposeCodeItem = {
  ticketId: "tck-9910-8829f3a8",
  currency: "BRL",
  usdAmount: null,
  createdAt: "2026-11-29T11:19:00.000Z",
  purposeCode: {
    status: "NOT_APPLICABLE",
    code: null,
    description: null,
    band: null,
    informedAt: null,
  },
};

const CATALOG_UP_TO_50K: PurposeCodeCatalogResponse = {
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

function makeListResponse(
  items: ReceivePurposeCodeItem[],
  total = items.length,
): ReceivePurposeCodeListResponse {
  return {
    items,
    pagination: {
      page: 1,
      limit: 20,
      total,
      totalPages: Math.max(1, Math.ceil(total / 20)),
    },
  };
}

beforeEach(() => {
  listReceivePurposeCodesMock.mockReset();
  getPurposeCodeCatalogMock.mockReset();
  informReceivePurposeCodeMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("PurposeCodesView", () => {
  it("lists AWAITING, INFORMED (code, description, date), and NOT_APPLICABLE without action, and filters by status", async () => {
    listReceivePurposeCodesMock.mockImplementation(
      (params?: { purposeCodeStatus?: string }) => {
        if (params?.purposeCodeStatus === "AWAITING") {
          return Promise.resolve(makeListResponse([AWAITING_ITEM_1], 1));
        }
        if (params?.purposeCodeStatus === "INFORMED") {
          return Promise.resolve(makeListResponse([INFORMED_ITEM], 1));
        }
        return Promise.resolve(
          makeListResponse([AWAITING_ITEM_1, INFORMED_ITEM, NOT_APPLICABLE_ITEM], 3),
        );
      },
    );

    render(<PurposeCodesView />);

    await waitFor(() => {
      expect(screen.getByTestId("purpose-pending-banner")).toBeTruthy();
    });

    // Pending count from server AWAITING snapshot
    expect(screen.getByTestId("purpose-pending-count").textContent).toBe("1");

    // Table rows: verify AWAITING has action, INFORMED shows code/description/date without action, NOT_APPLICABLE has no action
    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");
    // header + 3 rows
    expect(rows).toHaveLength(4);
    const [, awaitingRow, informedRow, notApplicableRow] = rows;
    if (!awaitingRow || !informedRow || !notApplicableRow) {
      throw new Error("Expected 3 data rows");
    }

    // AWAITING row
    expect(
      within(awaitingRow).getByRole("button", { name: /informar finalidade/i }),
    ).toBeTruthy();

    // INFORMED row: code, description, date, and NO button
    expect(within(informedRow).getByText("12995")).toBeTruthy();
    expect(
      within(informedRow).getByText("Compra ou venda de mercadoria"),
    ).toBeTruthy();
    expect(within(informedRow).getByText(/informada em/i)).toBeTruthy();
    expect(
      within(informedRow).queryByRole("button", { name: /informar finalidade/i }),
    ).toBeNull();

    // NOT_APPLICABLE row: shows "Não se aplica" and NEVER shows an action button
    expect(within(notApplicableRow).getByText(/não se aplica/i)).toBeTruthy();
    expect(
      within(notApplicableRow).queryByRole("button", { name: /informar finalidade/i }),
    ).toBeNull();

    // Filter to INFORMED passes exact API enum
    fireEvent.click(screen.getByRole("button", { name: "Informadas" }));
    await waitFor(() => {
      expect(listReceivePurposeCodesMock).toHaveBeenCalledWith(
        expect.objectContaining({ purposeCodeStatus: "INFORMED", page: 1 }),
      );
    });

    // Filter to AWAITING passes exact API enum
    fireEvent.click(
      screen.getByRole("button", { name: /aguardando finalidade/i }),
    );
    await waitFor(() => {
      expect(listReceivePurposeCodesMock).toHaveBeenCalledWith(
        expect.objectContaining({ purposeCodeStatus: "AWAITING", page: 1 }),
      );
    });
  });

  it("submits purpose code successfully, refetches queue, and updates pending count from new snapshot", async () => {
    let awaitingItems = [AWAITING_ITEM_1, AWAITING_ITEM_2];
    let allItems = [AWAITING_ITEM_1, AWAITING_ITEM_2, INFORMED_ITEM];

    listReceivePurposeCodesMock.mockImplementation(
      (params?: { purposeCodeStatus?: string }) => {
        if (params?.purposeCodeStatus === "AWAITING") {
          return Promise.resolve(
            makeListResponse(awaitingItems, awaitingItems.length),
          );
        }
        return Promise.resolve(makeListResponse(allItems, allItems.length));
      },
    );
    getPurposeCodeCatalogMock.mockResolvedValue(CATALOG_UP_TO_50K);
    informReceivePurposeCodeMock.mockImplementation(async () => {
      // Simulate server state changing AFTER Avenia accepts PATCH
      awaitingItems = [AWAITING_ITEM_2];
      const informedPurpose = {
        status: "INFORMED" as const,
        code: "12995",
        description: "Compra ou venda de mercadoria",
        band: "UP_TO_50K",
        informedAt: "2026-12-09T18:00:00.000Z",
      };
      allItems = [
        {
          ...AWAITING_ITEM_1,
          purposeCode: informedPurpose,
        },
        AWAITING_ITEM_2,
        INFORMED_ITEM,
      ];
      return {
        ticketId: AWAITING_ITEM_1.ticketId,
        status: "INFORMED",
        purposeCode: informedPurpose,
        ticket: {},
      };
    });

    render(<PurposeCodesView />);

    await waitFor(() => {
      expect(screen.getByTestId("purpose-pending-count").textContent).toBe("2");
    });

    // Open drawer for AWAITING_ITEM_1 (UP_TO_50K)
    const table = screen.getByRole("table");
    const row1 = within(table).getAllByRole("row")[1];
    if (!row1) throw new Error("Expected first data row");
    fireEvent.click(
      within(row1).getByRole("button", { name: /informar finalidade/i }),
    );

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(getPurposeCodeCatalogMock).toHaveBeenCalledWith("UP_TO_50K");
    });

    // Select code from API catalog
    fireEvent.click(within(dialog).getByRole("combobox"));
    fireEvent.click(within(dialog).getByRole("option", { name: /12995/ }));

    // Confirm irreversibility checkbox
    fireEvent.click(within(dialog).getByRole("checkbox"));

    // Submit
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    await waitFor(() => {
      expect(informReceivePurposeCodeMock).toHaveBeenCalledTimes(1);
    });

    const firstCall = informReceivePurposeCodeMock.mock.calls[0];
    expect(firstCall).toBeDefined();
    const [sentTicketId, sentBody, sentKey] = firstCall ?? [];
    expect(sentTicketId).toBe(AWAITING_ITEM_1.ticketId);
    expect(sentBody).toEqual({ purposeCode: "12995" });
    expect(sentKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    // Success message shown AND pending count dropped from 2 -> 1 via server snapshot refetch
    await waitFor(() => {
      expect(within(dialog).getByText(/finalidade informada/i)).toBeTruthy();
      expect(screen.getByTestId("purpose-pending-count").textContent).toBe("1");
    });
  });

  it("handles 400 invalid code from Avenia with aria-invalid + aria-describedby", async () => {
    listReceivePurposeCodesMock.mockResolvedValue(
      makeListResponse([AWAITING_ITEM_1], 1),
    );
    getPurposeCodeCatalogMock.mockResolvedValue(CATALOG_UP_TO_50K);
    informReceivePurposeCodeMock.mockRejectedValue(
      new ApiError(400, "Código inválido", "PURPOSE_CODE_INVALID"),
    );

    render(<PurposeCodesView />);
    await waitFor(() => {
      expect(screen.getByTestId("purpose-pending-banner")).toBeTruthy();
    });

    fireEvent.click(
      within(screen.getByTestId("purpose-pending-banner")).getByRole("button", {
        name: /informar finalidade/i,
      }),
    );

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByRole("combobox")).toBeTruthy();
    });

    fireEvent.click(within(dialog).getByRole("combobox"));
    fireEvent.click(within(dialog).getByRole("option", { name: /12995/ }));
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toMatch(/Avenia não aceitou/i);
    const combobox = within(dialog).getByRole("combobox");
    expect(combobox.getAttribute("aria-invalid")).toBe("true");
    expect(combobox.getAttribute("aria-describedby")).toBe(alert.id);
  });

  it("handles 409 conflict with Avenia message and triggers refetch", async () => {
    listReceivePurposeCodesMock.mockResolvedValue(
      makeListResponse([AWAITING_ITEM_1], 1),
    );
    getPurposeCodeCatalogMock.mockResolvedValue(CATALOG_UP_TO_50K);
    informReceivePurposeCodeMock.mockRejectedValue(
      new ApiError(409, "Conflito", "PURPOSE_CODE_CONFLICT"),
    );

    render(<PurposeCodesView />);
    await waitFor(() => {
      expect(screen.getByTestId("purpose-pending-banner")).toBeTruthy();
    });
    const callsBeforeSubmit = listReceivePurposeCodesMock.mock.calls.length;

    fireEvent.click(
      within(screen.getByTestId("purpose-pending-banner")).getByRole("button", {
        name: /informar finalidade/i,
      }),
    );

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByRole("combobox")).toBeTruthy();
    });

    fireEvent.click(within(dialog).getByRole("combobox"));
    fireEvent.click(within(dialog).getByRole("option", { name: /12995/ }));
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toMatch(
      /Avenia já tem um código de finalidade diferente informado/i,
    );
    await waitFor(() => {
      expect(listReceivePurposeCodesMock.mock.calls.length).toBeGreaterThan(
        callsBeforeSubmit,
      );
    });
  });

  it("reuses the exact same Idempotency-Key on retry and generates a new key after editing the code", async () => {
    listReceivePurposeCodesMock.mockResolvedValue(
      makeListResponse([AWAITING_ITEM_1], 1),
    );
    getPurposeCodeCatalogMock.mockResolvedValue(CATALOG_UP_TO_50K);
    informReceivePurposeCodeMock
      .mockRejectedValueOnce(new ApiError(503, "Indisponível"))
      .mockRejectedValueOnce(new ApiError(503, "Indisponível"))
      .mockResolvedValueOnce({
        ticketId: AWAITING_ITEM_1.ticketId,
        status: "INFORMED",
        purposeCode: {
          status: "INFORMED",
          code: "46002",
          description: "Serviço de computação e informação",
          band: "UP_TO_50K",
          informedAt: "2026-12-09T18:00:00.000Z",
        },
        ticket: {},
      });

    render(<PurposeCodesView />);
    await waitFor(() => {
      expect(screen.getByTestId("purpose-pending-banner")).toBeTruthy();
    });

    fireEvent.click(
      within(screen.getByTestId("purpose-pending-banner")).getByRole("button", {
        name: /informar finalidade/i,
      }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByRole("combobox")).toBeTruthy();
    });

    // Attempt 1 with code 12995 -> fails 503
    fireEvent.click(within(dialog).getByRole("combobox"));
    fireEvent.click(within(dialog).getByRole("option", { name: /12995/ }));
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Informar finalidade" }),
    );

    const retryBtn = await within(dialog).findByRole("button", {
      name: /tentar novamente/i,
    });
    // Retry same attempt -> MUST reuse exact same Idempotency-Key
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(informReceivePurposeCodeMock).toHaveBeenCalledTimes(2);
    });
    const firstKey = informReceivePurposeCodeMock.mock.calls[0]?.[2];
    const retryKey = informReceivePurposeCodeMock.mock.calls[1]?.[2];
    expect(firstKey).toBeTruthy();
    expect(retryKey).toBe(firstKey);

    // Edit selection to 46002 -> MUST generate a brand-new Idempotency-Key
    fireEvent.click(
      within(dialog).getByRole("button", { name: /alterar código/i }),
    );
    fireEvent.click(within(dialog).getByRole("combobox"));
    fireEvent.click(within(dialog).getByRole("option", { name: /46002/ }));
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

  it("renders KYB verification handoff on HTTP 403", async () => {
    listReceivePurposeCodesMock.mockRejectedValue(
      new ApiError(403, "Sua conta está em análise.", "KYB_PENDING"),
    );

    render(<PurposeCodesView />);

    const handoff = await screen.findByTestId("purpose-kyb-handoff");
    expect(handoff.textContent).toMatch(/verificação necessária/i);
    const link = within(handoff).getByRole("link", {
      name: /concluir verificação/i,
    });
    expect(link.getAttribute("href")).toBe("/configuracoes/verificacao");
  });

  it("renders scoped empty-state copy for Todos, Aguardando finalidade, and Informadas", async () => {
    listReceivePurposeCodesMock.mockResolvedValue(makeListResponse([], 0));

    render(<PurposeCodesView />);

    const emptyAll = await screen.findByTestId("purpose-empty-state");
    expect(emptyAll.textContent).toBe(
      "Nenhum recebimento com finalidade a informar ou informada no momento.",
    );

    fireEvent.click(
      screen.getByRole("button", { name: /aguardando finalidade/i }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("purpose-empty-state").textContent).toBe(
        "Nenhum recebimento aguardando finalidade.",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Informadas" }));
    await waitFor(() => {
      expect(screen.getByTestId("purpose-empty-state").textContent).toBe(
        "Nenhuma finalidade informada ainda.",
      );
    });
  });
});
