import { vi } from "vitest";

/** The API behind the BFF, for the tests of these screens. Only the network is false. */

export interface Call {
  route: string;
  url: string;
  key: string | null;
  body: unknown;
}

type Answer = Response | Promise<Response>;
export type Routes = Record<string, (call: Call) => Answer>;

export const json = (body: unknown, status = 200) => Response.json(body, { status });

export const QUOTE = {
  outputCurrency: "USD",
  outputAmount: 1000,
  inputCurrency: "BRLA",
  inputAmount: 5432.1,
  purposeCodeBand: "UP_TO_50K",
  fees: [
    { label: "Tarifa Avenia", amount: 25.5, currency: "BRL" },
    { label: "Comissão Bravachain", amount: 40, currency: "BRL" },
  ],
  validForSeconds: 15,
};

export const PAYOUT = {
  id: "pay_1",
  status: "PROCESSING",
  outputCurrency: "USD",
  outputAmount: "1000",
  debitAmountBrl: "5432.1",
  purposeCode: "P100",
  beneficiaryId: "ben_1",
  documentId: "doc_1",
  paymentReference: "INV 2026-1",
  fees: QUOTE.fees,
  message: null as string | null,
  createdAt: "2026-12-30T12:00:00.000Z",
  updatedAt: "2026-12-30T12:05:00.000Z",
};

const same = (text: string) => ({ pt: text, en: text, es: text });

const happy: Routes = {
  "GET /api/auth/session": () => json({ userId: "user_1" }),
  "GET /v1/withdraw/swift/availability": () =>
    json({ swiftUsdUnlocked: true, brlUnlocked: true }),
  "GET /v1/withdraw/swift": () => json({ items: [] }),
  "GET /v1/wallet": () =>
    json({ userId: "user_1", accounts: [{ currency: "BRL", balance: "9000.00" }] }),
  "POST /v1/withdraw/swift/quote": () => json(QUOTE),
  "GET /v1/withdraw/swift/purpose-codes": () =>
    json({
      purposeCodes: [
        { code: "P100", group: same("Serviços"), description: same("Consultoria técnica") },
        { code: "P200", group: same("Bens"), description: same("Importação") },
      ],
    }),
  "POST /v1/withdraw/swift/beneficiaries": () => json({ beneficiaryId: "ben_1" }, 201),
  "POST /v1/withdraw/swift/documents": () => json({ documentId: "doc_1", ready: true }, 201),
  "POST /v1/withdraw/swift": () => json(PAYOUT, 201),
};

export function fakeApi(over: Routes = {}) {
  const routes: Routes = { ...happy, ...over };
  const calls: Call[] = [];
  vi.stubGlobal("fetch", (input: string, init: RequestInit = {}) => {
    const url = String(input);
    const path = url.replace("/api/backend", "").split("?")[0];
    const route = `${init.method ?? "GET"} ${path}`;
    const call: Call = {
      route,
      url,
      key: new Headers(init.headers).get("Idempotency-Key"),
      body: typeof init.body === "string" ? JSON.parse(init.body) : (init.body ?? null),
    };
    calls.push(call);
    const answer = routes[route];
    return answer ? Promise.resolve(answer(call)) : Promise.reject(new Error(`no ${route}`));
  });
  return { routes, calls, to: (route: string) => calls.filter((call) => call.route === route) };
}

export const SEND = "POST /v1/withdraw/swift";
export const LIST = "GET /v1/withdraw/swift";
export const QUOTES = "POST /v1/withdraw/swift/quote";
