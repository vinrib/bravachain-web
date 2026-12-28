// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { submissionBody } from "./dossier.fixtures";

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

import type { Submission } from "./submission";
import { SITUATION_POLL_MS, useSubmission } from "./use-submission";

let body: unknown;
const reads = () => apiFetchMock.mock.calls.length;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
async function setVisible(visible: boolean) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(visible ? "visible" : "hidden");
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
}
async function mount() {
  const view = renderHook(() => useSubmission());
  await wait(0);
  return view;
}

beforeEach(() => {
  vi.useFakeTimers();
  body = submissionBody("enviando");
  apiFetchMock.mockReset().mockImplementation(async () => {
    if (body instanceof Error) throw body;
    return body;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("reading the situation again", () => {
  it("reads every 15 seconds while it is being sent, and stops when it changes", async () => {
    expect(SITUATION_POLL_MS).toBe(15_000);
    const { result } = await mount();
    expect(reads()).toBe(1);
    await wait(14_999);
    expect(reads()).toBe(1);
    await wait(1);
    expect(reads()).toBe(2);
    await wait(15_000);
    expect(reads()).toBe(3);
    body = submissionBody("em_analise");
    await wait(15_000);
    expect(result.current.data?.situacao).toBe("em_analise");
    await wait(60_000);
    expect(reads()).toBe(4);
  });

  it("stops with the tab hidden and reads at once when it is back", async () => {
    await mount();
    await setVisible(false);
    await wait(120_000);
    expect(reads()).toBe(1);
    await setVisible(true);
    expect(reads()).toBe(2);
    await wait(15_000);
    expect(reads()).toBe(3);
  });

  it("does not go on when the tab is hidden during a reading", async () => {
    await mount();
    let finish: (value: unknown) => void = () => {};
    apiFetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await wait(15_000);
    expect(reads()).toBe(2);
    await setVisible(false);
    await act(async () => finish(submissionBody("enviando")));
    await wait(60_000);
    expect(reads()).toBe(2);
  });

  it("keeps the last situation, and goes on, when a reading fails", async () => {
    const { result } = await mount();
    body = new Error("network");
    await wait(15_000);
    expect(result.current.data?.situacao).toBe("enviando");
    body = submissionBody("aprovado");
    await wait(15_000);
    expect(result.current.data?.situacao).toBe("aprovado");
  });

  it.each(["nao_enviado", "em_analise", "precisa_suporte", "aprovado", "recusado"])(
    "never does it in %s",
    async (situacao) => {
      body = submissionBody(situacao);
      await mount();
      await wait(60_000);
      expect(reads()).toBe(1);
    },
  );

  it("stops when the screen is gone", async () => {
    const { unmount } = await mount();
    unmount();
    await wait(60_000);
    expect(reads()).toBe(1);
  });

  it("does not let an older reading replace what was answered to the sending", async () => {
    let finish: (value: unknown) => void = () => {};
    apiFetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const { result } = await mount();
    act(() => result.current.put(submissionBody("em_analise") as Submission));
    await act(async () => finish(submissionBody("nao_enviado")));
    expect(result.current.data?.situacao).toBe("em_analise");
  });
});
