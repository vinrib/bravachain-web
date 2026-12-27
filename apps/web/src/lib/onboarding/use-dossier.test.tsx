// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { completenessBody, dossierBody } from "./dossier.fixtures";

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

import { useDossier, useDossierCompleteness } from "./use-dossier";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("reads in StrictMode", () => {
  it("shows the read of the mounted effect, not the one left behind", async () => {
    const answers: Array<(body: unknown) => void> = [];
    apiFetchMock.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const { result } = renderHook(() => useDossier(), { wrapper: StrictMode });
    expect(answers).toHaveLength(2);
    await act(async () => answers[0]!(dossierBody({ empresa: { razaoSocial: "Antiga" } })));
    expect(result.current.data).toBeNull();
    expect(result.current.loading).toBe(true);
    await act(async () => answers[1]!(dossierBody({ empresa: { razaoSocial: "Nova" } })));
    expect(result.current.data?.empresa.razaoSocial).toBe("Nova");
    expect(result.current.loading).toBe(false);
  });

  it("keeps the last reading on the screen while it reads again", async () => {
    apiFetchMock.mockResolvedValue(completenessBody());
    const { result } = renderHook(() => useDossierCompleteness(), { wrapper: StrictMode });
    await waitFor(() => expect(result.current.data).not.toBeNull());
    act(() => result.current.reload());
    expect(result.current.loading).toBe(true);
    expect(result.current.data).not.toBeNull();
    await waitFor(() => expect(result.current.loading).toBe(false));
  });
});
