import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, ApiError } from "./client-api";

const answer = (status: number, body: string) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
const failure = () => apiFetch("/x").then(() => null, (error: unknown) => error as ApiError);

afterEach(() => vi.unstubAllGlobals());

describe("errors of apiFetch", () => {
  it("keeps the whole body besides the code and the status", async () => {
    const body = { code: "dossier_incomplete", message: "Falta", faltando: [{ chave: "cnpj" }] };
    answer(409, JSON.stringify(body));
    const error = await failure();
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: "dossier_incomplete", message: "Falta", body });
  });

  it("has no body when the answer is not JSON", async () => {
    answer(502, "<html>");
    expect(await failure()).toMatchObject({ status: 502, code: undefined, body: null });
  });
});
