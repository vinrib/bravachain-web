import { afterEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ serverEnv: { backendApiUrl: "http://backend.test" } }));
vi.mock("@/lib/auth/session", () => ({
  getAccessToken: async () => "token",
  getRefreshToken: async () => undefined,
  setSession: vi.fn(),
  clearSession: vi.fn(),
}));
vi.mock("@/lib/auth/backend", () => ({ refreshTokens: vi.fn() }));

import { GET } from "./route";

afterEach(() => vi.unstubAllGlobals());

it("hands over the PDF of a receipt with the file name that the API gave", async () => {
  const disposition = 'attachment; filename="comprovante-recebimento-le_1.pdf"';
  const upstream = vi.fn(
    async () =>
      new Response("%PDF-1.3", {
        headers: { "content-type": "application/pdf", "content-disposition": disposition },
      }),
  );
  vi.stubGlobal("fetch", upstream);

  const path = ["v1", "statement", "inbound", "le_1", "receipt"];
  const response = await GET(new Request(`http://localhost/api/backend/${path.join("/")}`), {
    params: Promise.resolve({ path }),
  });

  expect(upstream).toHaveBeenCalledWith(
    "http://backend.test/v1/statement/inbound/le_1/receipt",
    expect.objectContaining({ method: "GET" }),
  );
  expect(response.headers.get("content-disposition")).toBe(disposition);
  expect(response.headers.get("content-type")).toBe("application/pdf");
  expect(await response.text()).toBe("%PDF-1.3");
});
