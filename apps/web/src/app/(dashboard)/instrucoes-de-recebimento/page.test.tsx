// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import ptMessages from "@/locales/pt.json";
import enMessages from "@/locales/en.json";
import esMessages from "@/locales/es.json";
import InstrucoesPage from "./page";
import { getAccounts } from "@/lib/receive/api";
import { accountFields, settlementFor } from "@/lib/receive/account-content";
import type { AccountsResponse } from "@/lib/receive/types";

vi.mock("@/lib/receive/api", () => ({
  getAccounts: vi.fn(),
}));

const mockedGetAccounts = vi.mocked(getAccounts);

/**
 * Production-shape fixture for GET /v1/receive/accounts:
 * - USD with accountNumber + routingNumber + accountType + paymentRail
 * - EUR with iban + swift + beneficiaryAddress
 */
const ACCOUNTS_FIXTURE: AccountsResponse = {
  accounts: [
    {
      currency: "USD",
      beneficiaryName: "ACME EXPORTADORA LTDA",
      bankName: "Modulus Bank",
      bankAddress: "123 Main St, New York, NY 10001, USA",
      accountNumber: "3123456789",
      routingNumber: "026073150",
      accountType: "CHECKING",
      paymentRail: "ACH / Wire",
      reference: "BRV-102938",
      confirmedAt: "2026-10-01T12:00:00Z",
    },
    {
      currency: "EUR",
      beneficiaryName: "ACME EXPORTADORA LTDA",
      beneficiaryAddress: "Av. Paulista, 1000, São Paulo, SP, Brasil",
      bankName: "Modulus Bank EU",
      iban: "DE89 3704 0044 0532 0130 00",
      swift: "COBADEFFXXX",
      confirmedAt: "2026-10-02T12:00:00Z",
    },
  ],
  pendingCurrencies: [],
};

function renderPage(locale: "pt" | "en" | "es" = "pt") {
  const messages =
    locale === "en" ? enMessages : locale === "es" ? esMessages : ptMessages;
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <InstrucoesPage />
    </NextIntlClientProvider>,
  );
}

/** Extracts displayed [label, value] pairs in DOM order from the AccountCard fields list. */
function readRenderedAccountFieldPairs(): Array<[string, string]> {
  const list = screen.getByTestId("account-fields-list");
  return Array.from(list.children).map((row) => {
    const paragraphs = row.querySelectorAll("p");
    return [
      paragraphs[0]?.textContent?.trim() ?? "",
      paragraphs[1]?.textContent?.trim() ?? "",
    ];
  });
}

beforeEach(() => {
  mockedGetAccounts.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("InstrucoesPage — critical account fields regression", () => {
  it("renders USD and EUR fields with exact labels, values, and order identical to accountFields()", async () => {
    mockedGetAccounts.mockResolvedValueOnce(ACCOUNTS_FIXTURE);
    renderPage("pt");

    await waitFor(() => {
      expect(screen.getByTestId("account-fields-list")).toBeTruthy();
    });

    const expectedUsd = accountFields(
      ACCOUNTS_FIXTURE.accounts[0]!,
      ptMessages.receiveAccount,
    ).map((f) => [f.label, f.value]);

    // USD is selected by default
    expect(readRenderedAccountFieldPairs()).toEqual([
      ["Titular", "ACME EXPORTADORA LTDA"],
      ["Banco", "Modulus Bank"],
      ["Endereço do banco", "123 Main St, New York, NY 10001, USA"],
      ["Número da conta", "3123456789"],
      ["Routing (ABA)", "026073150"],
      ["Tipo de conta", "Corrente"],
      ["Tipo de transferência", "ACH / Wire"],
      ["Referência", "BRV-102938"],
    ]);
    expect(readRenderedAccountFieldPairs()).toEqual(expectedUsd);

    // Switch to EUR tab
    fireEvent.click(screen.getByRole("tab", { name: /EUR/i }));

    const expectedEur = accountFields(
      ACCOUNTS_FIXTURE.accounts[1]!,
      ptMessages.receiveAccount,
    ).map((f) => [f.label, f.value]);

    expect(readRenderedAccountFieldPairs()).toEqual([
      ["Titular", "ACME EXPORTADORA LTDA"],
      ["Endereço do beneficiário", "Av. Paulista, 1000, São Paulo, SP, Brasil"],
      ["Banco", "Modulus Bank EU"],
      ["IBAN", "DE89 3704 0044 0532 0130 00"],
      ["SWIFT/BIC", "COBADEFFXXX"],
    ]);
    expect(readRenderedAccountFieldPairs()).toEqual(expectedEur);
  });

  it("reuses copyAll with exact field labels, values, and order on 'Copiar tudo'", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    mockedGetAccounts.mockResolvedValueOnce(ACCOUNTS_FIXTURE);

    renderPage("pt");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Copiar tudo/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Copiar tudo/i }));

    expect(writeText).toHaveBeenCalledWith(
      [
        "Titular: ACME EXPORTADORA LTDA",
        "Banco: Modulus Bank",
        "Endereço do banco: 123 Main St, New York, NY 10001, USA",
        "Número da conta: 3123456789",
        "Routing (ABA): 026073150",
        "Tipo de conta: Corrente",
        "Tipo de transferência: ACH / Wire",
        "Referência: BRV-102938",
      ].join("\n"),
    );
  });
});

describe("InstrucoesPage — redesigned frame, states, and constraints", () => {
  it("renders neutral 3-step block, real currency pills only, summary pills, availability, exclusive notice, single action, and /extrato link", async () => {
    mockedGetAccounts.mockResolvedValueOnce(ACCOUNTS_FIXTURE);
    renderPage("pt");

    await waitFor(() => {
      expect(screen.getByTestId("account-card")).toBeTruthy();
    });

    // 1. Neutral 3-step block
    const banner = screen.getByTestId("receive-steps-banner");
    expect(banner.textContent).toContain(
      "Pagador no exterior envia em dólar ou euro para a sua conta dedicada.",
    );
    expect(banner.textContent).toContain(
      "Convertemos o valor para reais com segurança.",
    );
    expect(banner.textContent).toContain(
      "O valor em reais entra no saldo da sua conta. Você saca via PIX quando quiser.",
    );
    expect(banner.textContent).not.toMatch(/em minutos|poucas horas|chave PIX automática/i);

    // 2. Currency selector strictly from API (USD, EUR) — no BRL, no Wire/ACH tabs, no SWIFT em breve
    const currencyTablist = screen.getByRole("tablist", {
      name: /Selecionar moeda/i,
    });
    const currencyTabs = within(currencyTablist).getAllByRole("tab");
    expect(currencyTabs.map((el) => el.textContent?.trim())).toEqual([
      "USD",
      "EUR",
    ]);
    expect(screen.queryByText(/SWIFT.*em breve/i)).toBeNull();
    expect(screen.queryByText(/SEPA Instant/i)).toBeNull();

    // 3. Summary details pills ("Prazo" -> "Quem pode pagar" -> "Comissão") with real data only
    const summary = screen.getByTestId("rail-summary-card");
    const usdSettlement = settlementFor("USD")!;
    expect(summary.textContent).toContain("Informações resumidas");
    expect(summary.textContent).toContain(usdSettlement.lines[0]!.time);
    expect(summary.textContent).toContain(usdSettlement.lines[1]!.time);

    fireEvent.click(within(summary).getByRole("tab", { name: "Quem pode pagar" }));
    expect(summary.textContent).toContain("Dólar americano (USD)");
    expect(summary.textContent).toContain("Wire ou ACH");

    fireEvent.click(within(summary).getByRole("tab", { name: "Comissão" }));
    expect(summary.textContent).toContain("Comissão Bravachain");
    expect(summary.textContent).toContain("Conforme proposta comercial");
    expect(summary.textContent).not.toMatch(/US\$\s*\d|R\$\s*\d|\d+%|Sem tarifa Bravachain/i);

    // Availability shows only real rails for USD
    const availability = screen.getByTestId("rail-availability-card");
    expect(availability.textContent).toContain("Wire doméstico (Fedwire)");
    expect(availability.textContent).toContain("ACH");
    expect(availability.textContent).not.toMatch(/SWIFT/i);

    // 4. Exclusive company notice
    expect(screen.getByTestId("exclusive-account-notice").textContent).toContain(
      "Esta conta é exclusiva da sua empresa",
    );

    // 5. Only "Copiar tudo" action — no PDF or email share
    expect(screen.getByRole("button", { name: /Copiar tudo/i })).toBeTruthy();
    expect(screen.queryByText(/Baixar PDF/i)).toBeNull();
    expect(screen.queryByText(/Compartilhar por e-mail/i)).toBeNull();

    // 6. Link to /extrato
    const trackLink = screen.getByTestId("track-payments-link");
    expect(trackLink.textContent).toContain("Acompanhar pagamentos recebidos");
    expect(trackLink.getAttribute("href")).toBe("/extrato");
  });

  it("renders PendingAccountCard for a currency in pendingCurrencies without inventing account fields", async () => {
    mockedGetAccounts.mockResolvedValueOnce({
      accounts: [ACCOUNTS_FIXTURE.accounts[0]!],
      pendingCurrencies: ["EUR"],
    });
    renderPage("pt");

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /EUR/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("tab", { name: /EUR/i }));

    const pendingCard = screen.getByTestId("pending-account-card");
    expect(pendingCard.textContent).toContain("Conta em euro (EUR)");
    expect(pendingCard.textContent).toContain("está sendo ativada");
    expect(screen.queryByTestId("account-card")).toBeNull();
    expect(screen.queryByRole("button", { name: /Copiar tudo/i })).toBeNull();

    // Rail summary updates to EUR SEPA
    const summary = screen.getByTestId("rail-summary-card");
    expect(summary.textContent).toContain("SEPA");
    expect(summary.textContent).toContain("1 a 2 dias úteis");
    expect(summary.textContent).not.toMatch(/SEPA Instant|SWIFT/i);
  });

  it("renders the current empty state when accounts and pendingCurrencies are both empty", async () => {
    mockedGetAccounts.mockResolvedValueOnce({
      accounts: [],
      pendingCurrencies: [],
    });
    renderPage("pt");

    await waitFor(() => {
      expect(screen.getByTestId("receive-empty-card")).toBeTruthy();
    });
    expect(screen.getByTestId("receive-empty-card").textContent).toContain(
      "Sua conta dedicada ainda está sendo configurada",
    );
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  it("renders error state with 'Tentar novamente' and retries getAccounts() on click", async () => {
    mockedGetAccounts
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(ACCOUNTS_FIXTURE);
    renderPage("pt");

    await waitFor(() => {
      expect(screen.getByTestId("receive-error-card")).toBeTruthy();
    });
    expect(
      within(screen.getByTestId("receive-error-card")).getByText(
        "Não foi possível carregar as instruções.",
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    await waitFor(() => {
      expect(screen.getByTestId("account-card")).toBeTruthy();
    });
    expect(mockedGetAccounts).toHaveBeenCalledTimes(2);
  });

  it("translates the redesigned screen chrome in en and es", async () => {
    mockedGetAccounts.mockResolvedValueOnce(ACCOUNTS_FIXTURE);
    renderPage("en");

    await waitFor(() => {
      expect(screen.getByTestId("account-card")).toBeTruthy();
    });
    expect(screen.getByRole("heading", { level: 1, name: "Receive" })).toBeTruthy();
    expect(screen.getByText("Summary details")).toBeTruthy();
    expect(
      screen.getByTestId("exclusive-account-notice").textContent,
    ).toContain("This account is exclusive to your company");
    expect(screen.getByRole("button", { name: /Copy all/i })).toBeTruthy();

    cleanup();

    mockedGetAccounts.mockResolvedValueOnce(ACCOUNTS_FIXTURE);
    renderPage("es");

    await waitFor(() => {
      expect(screen.getByTestId("account-card")).toBeTruthy();
    });
    expect(screen.getByRole("heading", { level: 1, name: "Recibir" })).toBeTruthy();
    expect(screen.getByText("Información resumida")).toBeTruthy();
    expect(
      screen.getByTestId("exclusive-account-notice").textContent,
    ).toContain("Esta cuenta es exclusiva de tu empresa");
    expect(screen.getByRole("button", { name: /Copiar todo/i })).toBeTruthy();
  });
});
