// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import { attemptStore, SETTLE_MS, type SendAttempt } from "@/lib/send-abroad/attempt";
import { fakeApi, json, LIST, PAYOUT, QUOTE, QUOTES, SEND, type Routes } from "./fake-api";

const push = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ push, replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { SendAbroadEntry } from "./send-abroad-entry";

// Each of these walks through the whole flow, with two lists of every country.
vi.setConfig({ testTimeout: 20_000 });

const t = pt.sendAbroad;
const IBAN = "DE89370400440532013000";
const T0 = new Date("2026-12-30T12:00:00Z").getTime();

function start(routes: Routes = {}) {
  const api = fakeApi(routes);
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <SendAbroadEntry />
    </NextIntlClientProvider>,
  );
  return api;
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function next(name = t.continue) {
  await waitFor(() => expect(button(name).disabled).toBe(false));
  fireEvent.click(button(name));
}

async function fillAmount(amount = "1000") {
  fireEvent.change(await screen.findByLabelText(t.amount.receives), { target: { value: amount } });
}
async function fillBeneficiary() {
  await screen.findByLabelText(t.beneficiary.name);
  type(t.beneficiary.name, "Acme GmbH");
  type(t.beneficiary.accountIban, "de89 3704 0044 0532 0130 00");
  type(t.beneficiary.bic, "cobadeff");
  type(t.beneficiary.bankName, "Commerzbank");
  type(t.beneficiary.bankCountry, "DE");
  type(t.beneficiary.country, "DE");
  type(t.beneficiary.street, "Hauptstrasse 1");
  type(t.beneficiary.city, "Berlin");
  type(t.beneficiary.state, "Berlin");
  type(new RegExp(`^${t.beneficiary.reference}`), "INV 2026-1");
}
async function pickPurpose() {
  fireEvent.click(await screen.findByRole("radio", { name: /Consultoria técnica/ }));
}
async function attach() {
  const file = new File(["%PDF-1.4"], "invoice.pdf", { type: "application/pdf" });
  fireEvent.change(await screen.findByLabelText(t.invoice.title), { target: { files: [file] } });
}
async function toReview() {
  await fillAmount();
  await next();
  await fillBeneficiary();
  await next();
  await pickPurpose();
  await next();
  await attach();
  await next();
  await screen.findByText("0:15");
  // The countdown starts in an effect, after what is on the screen.
  await act(async () => {});
}

function openAttempt(over: Partial<SendAttempt> = {}): SendAttempt {
  const attempt: SendAttempt = {
    key: "11111111-1111-4111-8111-111111111111",
    body: {
      outputCurrency: "USD",
      outputAmount: 1000,
      purposeCode: "P100",
      beneficiaryId: "ben_1",
      documentId: "doc_1",
      paymentReference: "INV 2026-1",
      maxDebitAmountBrl: 5432.1,
    },
    knownIds: [],
    dispatches: 1,
    lastLostAt: T0,
    ...over,
  };
  attemptStore("user_1").write(attempt);
  return attempt;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 20, now: T0 });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  push.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("entry", () => {
  it("says it is unavailable when the API has the feature off", async () => {
    start({
      "GET /v1/withdraw/swift/availability": () => json({ code: "feature_disabled" }, 404),
    });
    expect(await screen.findByText(t.entry.disabledTitle)).toBeTruthy();
    expect(screen.queryByText(/feature_disabled|404/)).toBeNull();
  });

  it("says it is unavailable when only the sending is off", async () => {
    start({ [LIST]: () => json({ code: "feature_disabled" }, 404) });
    expect(await screen.findByText(t.entry.disabledTitle)).toBeTruthy();
  });

  it.each([
    ["the account in reais is not unlocked", () => json({ brlUnlocked: false })],
    ["the company was not verified", () => json({ error: "KYB_PENDING" }, 403)],
    ["there is no account at Avenia", () => json({ code: "AVENIA_SUBACCOUNT_MISSING" }, 412)],
  ])("leads to the account status when %s", async (_name, availability) => {
    start({ "GET /v1/withdraw/swift/availability": availability });
    expect(await screen.findByText(t.entry.blockedTitle)).toBeTruthy();
    expect(screen.getByRole("link", { name: t.openAccountStatus }).getAttribute("href")).toBe(
      "/configuracoes/verificacao",
    );
  });

  it("does not block when the API does not say", async () => {
    start({ "GET /v1/withdraw/swift/availability": () => json({}) });
    expect(await screen.findByLabelText(t.amount.receives)).toBeTruthy();
  });

  it("offers to load again after an error", async () => {
    const api = start({ [LIST]: () => json({}, 502) });
    await screen.findByText(t.entry.error);
    api.routes[LIST] = () => json({ items: [] });
    fireEvent.click(button(t.retry));
    expect(await screen.findByLabelText(t.amount.receives)).toBeTruthy();
  });
});

describe("amount", () => {
  it("shows the total and the fees with the names that the API gives", async () => {
    const api = start();
    await fillAmount();
    expect(await screen.findByText("R$ 5.432,10")).toBeTruthy();
    expect(screen.getByText("Tarifa Avenia")).toBeTruthy();
    expect(screen.getByText("Comissão Bravachain")).toBeTruthy();
    expect(api.to(QUOTES).at(-1)!.body).toEqual({ outputCurrency: "USD", outputAmount: 1000 });
  });

  it("leaves out the fees of zero", async () => {
    const fees = [...QUOTE.fees, { label: "Tarifa zerada", amount: 0, currency: "BRL" }];
    start({ [QUOTES]: () => json({ ...QUOTE, fees }) });
    await fillAmount();
    expect(await screen.findByText("Tarifa Avenia")).toBeTruthy();
    expect(screen.queryByText("Tarifa zerada")).toBeNull();
  });

  it("warns that the balance is low, without blocking", async () => {
    start({ "GET /v1/wallet": () => json({ accounts: [{ currency: "BRL", balance: "10" }] }) });
    await fillAmount();
    expect(await screen.findByText(t.amount.lowBalance)).toBeTruthy();
    expect(button(t.continue).disabled).toBe(false);
  });

  it("blocks only USD while Avenia has not enabled it", async () => {
    start({
      "GET /v1/withdraw/swift/availability": () =>
        json({ swiftUsdUnlocked: false, brlUnlocked: true }),
    });
    await fillAmount();
    expect(screen.getByText(t.amount.usdLocked)).toBeTruthy();
    expect(button(t.continue).disabled).toBe(true);
    type(t.amount.currency, "EUR");
    expect(screen.queryByText(t.amount.usdLocked)).toBeNull();
    await waitFor(() => expect(button(t.continue).disabled).toBe(false));
  });

  it("goes on when Avenia only quotes with the purpose", async () => {
    start({ [QUOTES]: () => json({ code: "SWIFT_PURPOSE_CODE_REQUIRED" }, 400) });
    await fillAmount();
    expect(await screen.findByText(t.summary.afterPurpose)).toBeTruthy();
    expect(button(t.continue).disabled).toBe(false);
  });

  it("then shows the total once the purpose is chosen", async () => {
    start({
      [QUOTES]: ({ body }) =>
        (body as { purposeCode?: string }).purposeCode
          ? json(QUOTE)
          : json({ code: "SWIFT_PURPOSE_CODE_REQUIRED" }, 400),
    });
    await fillAmount();
    await next();
    await fillBeneficiary();
    await next();
    await pickPurpose();
    expect(await screen.findByText("R$ 5.432,10")).toBeTruthy();
  });
});

describe("beneficiary", () => {
  it("registers once and does not register again when nothing changed", async () => {
    const api = start();
    await fillAmount();
    await next();
    await fillBeneficiary();
    await next();
    await screen.findByRole("radio", { name: /Consultoria/ });
    fireEvent.click(button(t.back));
    await next();
    await screen.findByRole("radio", { name: /Consultoria/ });
    const sent = api.to("POST /v1/withdraw/swift/beneficiaries");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({
      beneficiaryName: "Acme GmbH",
      beneficiaryType: "company",
      accountStandard: "iban",
      currency: "USD",
      accountValue: IBAN,
      bic: "COBADEFF",
      bankName: "Commerzbank",
      bankCountry: "DE",
      street: "Hauptstrasse 1",
      city: "Berlin",
      state: "Berlin",
      country: "DE",
    });
  });

  it.each([
    ["empty", ""],
    ["only spaces", "   "],
  ])("does not register while the state is %s", async (_name, state) => {
    const api = start();
    await fillAmount();
    await next();
    await fillBeneficiary();
    type(t.beneficiary.state, state);
    await next();
    expect(screen.getByText(t.beneficiary.missing)).toBeTruthy();
    expect(api.to("POST /v1/withdraw/swift/beneficiaries")).toHaveLength(0);
  });

  it("marks the postal code as optional, and not the state", async () => {
    start();
    await fillAmount();
    await next();
    await screen.findByLabelText(t.beneficiary.name);
    const label = (id: string) => document.querySelector(`label[for="beneficiary-${id}"]`)!;
    expect(label("state").textContent).not.toContain(t.optional);
    expect(label("postalCode").textContent).toContain(t.optional);
  });

  it("registers a person with an account number", async () => {
    const api = start();
    await fillAmount();
    await next();
    await fillBeneficiary();
    type(t.beneficiary.type, "individual");
    type(t.beneficiary.accountType, "account_number");
    type(t.beneficiary.accountNumber, "000123456789");
    await next();
    await screen.findByRole("radio", { name: /Consultoria/ });
    expect(api.to("POST /v1/withdraw/swift/beneficiaries")[0]!.body).toMatchObject({
      beneficiaryType: "individual",
      accountStandard: "account_number",
      accountValue: "000123456789",
    });
  });

  it("registers again when the currency changes, and sends with the new one", async () => {
    let made = 0;
    const api = start({
      "POST /v1/withdraw/swift/beneficiaries": () => json({ beneficiaryId: `ben_${++made}` }, 201),
      [QUOTES]: ({ body }) =>
        json({ ...QUOTE, outputCurrency: (body as { outputCurrency: string }).outputCurrency }),
    });
    await fillAmount();
    await next();
    await fillBeneficiary();
    await next();
    await pickPurpose();
    fireEvent.click(button(t.back));
    fireEvent.click(button(t.back));
    type(t.amount.currency, "EUR");
    await next();
    await next();
    await screen.findByRole("radio", { name: /Consultoria/ });
    const sent = api.to("POST /v1/withdraw/swift/beneficiaries");
    expect(sent.map(({ body }) => (body as { currency: string }).currency)).toEqual(["USD", "EUR"]);
    expect(sent[1]!.key).not.toBe(sent[0]!.key);

    await next();
    await attach();
    await next();
    await next(t.review.confirm);
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(api.to(SEND)[0]!.body).toMatchObject({ outputCurrency: "EUR", beneficiaryId: "ben_2" });
  });

  it("asks for what is missing and refuses accents in the reference", async () => {
    const api = start();
    await fillAmount();
    await next();
    await fillBeneficiary();
    type(t.beneficiary.city, "");
    type(new RegExp(`^${t.beneficiary.reference}`), "Serviço");
    await next();
    expect(screen.getByText(t.beneficiary.missing)).toBeTruthy();
    expect(screen.getByText(t.beneficiary.referenceInvalid)).toBeTruthy();
    expect(api.to("POST /v1/withdraw/swift/beneficiaries")).toHaveLength(0);
  });
});

describe("purpose", () => {
  it("asks for the codes of the range in the quote, and finds them without accents", async () => {
    const api = start();
    await fillAmount();
    await next();
    await fillBeneficiary();
    await next();
    await screen.findByRole("radio", { name: /Importação/ });
    expect(api.to("GET /v1/withdraw/swift/purpose-codes").at(-1)!.url).toContain("band=UP_TO_50K");
    type(t.purpose.search, "importacao");
    expect(screen.getAllByRole("radio")).toHaveLength(1);
  });

  it("clears the choice when the range changes", async () => {
    const api = start();
    await fillAmount();
    await next();
    await fillBeneficiary();
    await next();
    await pickPurpose();
    fireEvent.click(button(t.back));
    fireEvent.click(button(t.back));
    api.routes[QUOTES] = () => json({ ...QUOTE, purposeCodeBand: "ABOVE_50K" });
    await fillAmount("90000");
    await next();
    await next();
    expect(await screen.findByText(t.purpose.changed)).toBeTruthy();
    expect((await screen.findByRole<HTMLInputElement>("radio", { name: /Consultoria/ })).checked).toBe(false);
    expect(button(t.continue).disabled).toBe(true);
  });

  it("does not let it be confirmed when the review comes with another range", async () => {
    const api = start();
    await fillAmount();
    await next();
    await fillBeneficiary();
    await next();
    await pickPurpose();
    await next();
    await attach();
    api.routes[QUOTES] = () => json({ ...QUOTE, purposeCodeBand: "ABOVE_50K" });
    await next();
    expect(await screen.findByText(t.review.bandChanged)).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.review.confirm })).toBeNull();
    fireEvent.click(button(t.review.pickPurpose));
    expect(await screen.findByText(t.purpose.changed)).toBeTruthy();
  });
});

describe("invoice", () => {
  async function toInvoice(routes: Routes) {
    const api = start(routes);
    await fillAmount();
    await next();
    await fillBeneficiary();
    await next();
    await pickPurpose();
    await next();
    return api;
  }

  it.each([
    ["503 from the API", () => json({ code: "DOCUMENT_NOT_READY" }, 503)],
    ["ready: false", () => json({ documentId: "doc_1", ready: false }, 201)],
  ])("asks for the file again with %s", async (_name, documents) => {
    const api = await toInvoice({ "POST /v1/withdraw/swift/documents": documents });
    await attach();
    expect(await screen.findByText(t.errors.documentNotReady)).toBeTruthy();
    expect(button(t.continue).disabled).toBe(true);
    api.routes["POST /v1/withdraw/swift/documents"] = () =>
      json({ documentId: "doc_2", ready: true }, 201);
    await attach();
    expect(await screen.findByText("invoice.pdf")).toBeTruthy();
    expect(button(t.continue).disabled).toBe(false);
  });

  it("sends it in the field `file`", async () => {
    const api = await toInvoice({});
    await attach();
    await screen.findByText("invoice.pdf");
    const body = api.to("POST /v1/withdraw/swift/documents")[0]!.body as FormData;
    expect((body.get("file") as File).name).toBe("invoice.pdf");
  });
});

describe("review and send", () => {
  it("quotes with the purpose and sends the total on the screen, with a UUID v4", async () => {
    const api = start();
    await toReview();
    expect(api.to(QUOTES).at(-1)!.body).toEqual({
      outputCurrency: "USD",
      outputAmount: 1000,
      purposeCode: "P100",
    });
    expect(screen.getByText("R$ 5.432,10")).toBeTruthy();
    await next(t.review.confirm);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/enviar-exterior/pay_1"));
    const [sent] = api.to(SEND);
    expect(sent!.body).toEqual({
      outputCurrency: "USD",
      outputAmount: 1000,
      purposeCode: "P100",
      beneficiaryId: "ben_1",
      documentId: "doc_1",
      paymentReference: "INV 2026-1",
      maxDebitAmountBrl: 5432.1,
    });
    expect(sent!.key).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    expect(attemptStore("user_1").read()).toBeNull();
  });

  it.each([
    ["200", PAYOUT, 200],
    ["202", { ...PAYOUT, status: "PENDING" }, 202],
  ])("follows the send after a %s", async (_name, body, status) => {
    start({ [SEND]: () => json(body, status) });
    await toReview();
    await next(t.review.confirm);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/enviar-exterior/pay_1"));
  });

  it("makes one request out of a double click", async () => {
    let answer: (response: Response) => void = () => {};
    const api = start({ [SEND]: () => new Promise((resolve) => (answer = resolve)) });
    await toReview();
    const confirm = button(t.review.confirm);
    act(() => {
      confirm.click();
      confirm.click();
    });
    fireEvent.click(confirm);
    expect(api.to(SEND)).toHaveLength(1);
    answer(json(PAYOUT, 201));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    fireEvent.click(confirm);
    expect(api.to(SEND)).toHaveLength(1);
  });

  it("turns into 'Atualizar cotação' when the quote expires", async () => {
    const api = start();
    await toReview();
    act(() => void vi.advanceTimersByTime(16_000));
    expect(screen.queryByRole("button", { name: t.review.confirm })).toBeNull();
    const before = api.to(QUOTES).length;
    fireEvent.click(button(t.review.refresh));
    expect(await screen.findByText("0:15")).toBeTruthy();
    expect(api.to(QUOTES)).toHaveLength(before + 1);
    expect(api.to(SEND)).toHaveLength(0);
  });

  it("shows the new quote after a 409 and only sends on a new click, with a new key", async () => {
    const quote = { ...QUOTE, inputAmount: 5500.25 };
    const api = start({ [SEND]: () => json({ code: "SWIFT_QUOTE_CHANGED", quote }, 409) });
    await toReview();
    await next(t.review.confirm);
    expect(await screen.findByText("R$ 5.500,25")).toBeTruthy();
    expect(screen.getByText(new RegExp(t.review.nothingDebited))).toBeTruthy();
    expect(screen.getByText(new RegExp(t.errors.quoteChanged))).toBeTruthy();
    act(() => void vi.advanceTimersByTime(5_000));
    expect(api.to(SEND)).toHaveLength(1);

    api.routes[SEND] = () => json(PAYOUT, 201);
    await next(t.review.confirm);
    await waitFor(() => expect(push).toHaveBeenCalled());
    const [first, second] = api.to(SEND);
    expect(second!.body).toMatchObject({ maxDebitAmountBrl: 5500.25 });
    expect(second!.key).not.toBe(first!.key);
  });

  it.each([
    [400, "INSUFFICIENT_BALANCE", t.errors.insufficientBalance],
    [412, "AVENIA_ACCOUNT_NOT_READY", t.errors.accountNotReady],
    [429, undefined, t.errors.rateLimited],
  ])("has its own text for %s %s", async (status, code, text) => {
    start({ [SEND]: () => json({ code }, status) });
    await toReview();
    await next(t.review.confirm);
    expect(await screen.findByText(new RegExp(text))).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    expect(attemptStore("user_1").read()).toBeNull();
  });

  it("does not send when the browser cannot keep the record", async () => {
    const api = start();
    await toReview();
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await next(t.review.confirm);
    expect(await screen.findByText(t.review.storageBlocked)).toBeTruthy();
    expect(api.to(SEND)).toHaveLength(0);
    blocked.mockRestore();
  });

  it("keeps the bank data out of the storage, the address and the console", async () => {
    const logs = (["log", "info", "warn", "error"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    start({ [SEND]: () => json({}, 502) });
    await toReview();
    await next(t.review.confirm);
    await screen.findByText(t.unresolved.title);
    const kept = JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      location.href,
      push.mock.calls,
      logs.map((log) => log.mock.calls),
    ]);
    expect(kept).toContain("ben_1");
    for (const secret of [IBAN, "COBADEFF", "Acme", "Commerzbank", "Hauptstrasse"]) {
      expect(kept).not.toContain(secret);
    }
    logs.forEach((log) => log.mockRestore());
  });
});

describe("send without a known result", () => {
  it.each([
    ["the answer is lost", () => Promise.reject(new TypeError("network"))],
    ["502", () => json({}, 502)],
    ["503", () => json({}, 503)],
    ["409 of a key already used", () => json({ code: "IDEMPOTENCY_KEY_REUSED" }, 409)],
  ])("does not say that it failed when %s, and repeats the same request", async (_name, lost) => {
    const api = start({ [SEND]: lost });
    await toReview();
    await next(t.review.confirm);
    expect(await screen.findByText(t.unresolved.title)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/falhou|não concluído/i);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(api.to(SEND)).toHaveLength(1);

    api.routes[SEND] = () => json(PAYOUT, 200);
    await next(t.unresolved.repeat);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/enviar-exterior/pay_1"));
    const [first, second] = api.to(SEND);
    expect(second!.key).toBe(first!.key);
    expect(second!.body).toEqual(first!.body);
  });

  it("says that the key was already used, when that is the answer", async () => {
    openAttempt();
    start({ [SEND]: () => json({ code: "IDEMPOTENCY_KEY_REUSED" }, 409) });
    await screen.findByText(t.unresolved.title);
    await next(t.unresolved.repeat);
    expect(await screen.findByText(new RegExp(t.errors.keyReused))).toBeTruthy();
  });

  it("comes back to the open send after a reload, and sends nothing alone", async () => {
    openAttempt();
    const api = start();
    expect(await screen.findByText(t.unresolved.title)).toBeTruthy();
    expect(await screen.findByText(t.unresolved.notFound)).toBeTruthy();
    expect(screen.queryByLabelText(t.amount.receives)).toBeNull();
    expect(screen.queryByRole("button", { name: t.unresolved.discard })).toBeNull();
    expect(api.to(SEND)).toHaveLength(0);
  });

  it("shows the send that it finds in the list", async () => {
    openAttempt({ knownIds: ["old"] });
    start({ [LIST]: () => json({ items: [PAYOUT, { ...PAYOUT, id: "old" }] }) });
    expect(await screen.findByText(t.unresolved.found)).toBeTruthy();
    fireEvent.click(button(t.openSend));
    expect(push).toHaveBeenCalledWith("/enviar-exterior/pay_1");
    expect(attemptStore("user_1").read()).toBeNull();
  });

  it("lets another send start only when this one can no longer get there", async () => {
    openAttempt({ lastLostAt: T0 - SETTLE_MS - 1000 });
    const api = start();
    expect(await screen.findByText(t.unresolved.canDiscard)).toBeTruthy();
    fireEvent.click(button(t.unresolved.discard));
    expect(await screen.findByLabelText(t.amount.receives)).toBeTruthy();
    expect(attemptStore("user_1").read()).toBeNull();
    expect(api.to(SEND)).toHaveLength(0);
  });

  it("does not let another send start while the list cannot be read", async () => {
    openAttempt({ lastLostAt: T0 - SETTLE_MS - 1000 });
    const api = start();
    await screen.findByText(t.unresolved.canDiscard);
    api.routes[LIST] = () => json({}, 502);
    fireEvent.click(button(t.unresolved.check));
    expect(await screen.findByText(t.errors.unavailable)).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.unresolved.discard })).toBeNull();
  });
});
