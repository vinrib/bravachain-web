// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { AUTOSAVE_DELAY_MS, useAutosave } from "./autosave";

interface Form {
  company: { name: string | null; site: string | null; city: string | null };
  declarations: { reason: string | null };
}

const INITIAL: Form = {
  company: { name: "Nova", site: "nova.com.br", city: null },
  declarations: { reason: null },
};

/** A request the test answers by hand. */
interface Call {
  section: keyof Form;
  changes: Record<string, unknown>;
  resolve: (body?: Record<string, unknown>) => Promise<void>;
  reject: () => Promise<void>;
}

let calls: Call[] = [];
const call = (index: number) => calls[index]!;

function sender(section: keyof Form) {
  return (changes: Record<string, unknown>) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      calls.push({
        section,
        changes,
        resolve: (body = {}) => act(async () => resolve(body)),
        reject: () => act(async () => reject(new Error("network"))),
      });
    });
}

const SEND = { company: sender("company"), declarations: sender("declarations") };
const mount = () => renderHook(() => useAutosave<Form>(INITIAL, SEND));
const wait = (ms = AUTOSAVE_DELAY_MS) => act(async () => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useAutosave", () => {
  it("starts with nothing to announce and sends nothing by itself", async () => {
    const { result } = mount();
    await wait(60_000);
    expect(result.current.status).toBe("idle");
    expect(calls).toEqual([]);
  });

  it("waits for a pause in the typing and sends only the changed field", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { name: "Nova I" }));
    await wait(AUTOSAVE_DELAY_MS - 1);
    act(() => result.current.edit("company", { name: "Nova Importadora" }));
    await wait(AUTOSAVE_DELAY_MS - 1);
    expect(calls).toHaveLength(0);
    await wait(1);
    expect(calls.map((c) => c.changes)).toEqual([{ name: "Nova Importadora" }]);
  });

  it("says saved only after the API answered", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A" }));
    expect(result.current.status).toBe("saving");
    await wait();
    expect(result.current.status).toBe("saving");
    await call(0).resolve();
    expect(result.current.status).toBe("saved");
    expect(result.current.unsaved).toBe(false);
  });

  it("does not send a value typed and undone", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { name: "X" }));
    act(() => result.current.edit("company", { name: "Nova" }));
    await wait();
    expect(calls).toEqual([]);
    expect(result.current.status).toBe("idle");
  });

  it("sends null to clear a field", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { site: null }));
    await wait();
    expect(call(0).changes).toEqual({ site: null });
    expect(result.current.values.company.site).toBeNull();
  });

  it("sends one request at a time, in the order of the edits", async () => {
    const { result } = mount();
    act(() => result.current.edit("declarations", { reason: "R" }));
    act(() => result.current.edit("company", { name: "A" }));
    await wait();
    expect(calls.map((c) => c.section)).toEqual(["declarations"]);
    await call(0).resolve();
    expect(calls.map((c) => c.section)).toEqual(["declarations", "company"]);
    expect(result.current.status).toBe("saving");
    await call(1).resolve();
    expect(result.current.status).toBe("saved");
  });

  it("never lets a late answer replace what was typed after it was sent", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A" }));
    await wait();
    act(() => result.current.edit("company", { name: "AB", city: "Rio Branco" }));
    await call(0).resolve({ name: "A", city: "servidor", site: "nova.com.br" });
    expect(result.current.values.company).toMatchObject({ name: "AB", city: "Rio Branco" });
    expect(result.current.status).toBe("saving");
    await wait();
    expect(call(1).changes).toEqual({ name: "AB", city: "Rio Branco" });
  });

  it("keeps the typed text as typed when the API answers in another format", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { name: "12.345" }));
    await wait();
    await call(0).resolve({ name: "12345" });
    expect(result.current.values.company.name).toBe("12.345");
  });

  it("sends the original value again when it is restored during a request", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A" }));
    await wait();
    act(() => result.current.edit("company", { name: "Nova" }));
    await call(0).resolve();
    await wait();
    expect(call(1).changes).toEqual({ name: "Nova" });
  });

  it("keeps the text on failure and sends it again on retry, with later edits", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A", site: "a.com" }));
    await wait();
    act(() => result.current.edit("company", { name: "AB" }));
    await call(0).reject();
    expect(result.current.status).toBe("error");
    expect(result.current.unsaved).toBe(true);
    expect(result.current.values.company).toMatchObject({ name: "AB", site: "a.com" });

    act(() => void result.current.flush());
    expect(call(1).changes).toEqual({ name: "AB", site: "a.com" });
    await call(1).resolve();
    expect(result.current.status).toBe("saved");
  });

  it("resends a value restored after a failure, since the API may have kept the other", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A" }));
    await wait();
    await call(0).reject();
    act(() => result.current.edit("company", { name: "Nova" }));
    await wait();
    expect(call(1).changes).toEqual({ name: "Nova" });
  });

  it("flush sends at once and resolves true when everything was saved", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A" }));
    let ok: boolean | undefined;
    act(() => void result.current.flush().then((v) => (ok = v)));
    expect(calls).toHaveLength(1);
    act(() => result.current.edit("declarations", { reason: "R" }));
    await call(0).resolve();
    expect(ok).toBeUndefined();
    await call(1).resolve();
    expect(ok).toBe(true);
  });

  it("flush resolves false when the API fails, and true with nothing pending", async () => {
    const { result } = mount();
    await act(async () => expect(await result.current.flush()).toBe(true));
    act(() => result.current.edit("company", { name: "A" }));
    let ok: boolean | undefined;
    act(() => void result.current.flush().then((v) => (ok = v)));
    await call(0).reject();
    expect(ok).toBe(false);
  });

  it("warns on closing the page only while something is not saved", async () => {
    const { result } = mount();
    const closing = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(closing()).toBe(false);
    act(() => result.current.edit("company", { name: "A" }));
    expect(closing()).toBe(true);
    await wait();
    expect(closing()).toBe(true);
    await call(0).reject();
    expect(closing()).toBe(true);
    act(() => void result.current.flush());
    await call(1).resolve();
    expect(closing()).toBe(false);
  });

  it("sends what is pending when the screen is left", () => {
    const { result, unmount } = mount();
    act(() => result.current.edit("company", { name: "A" }));
    unmount();
    expect(calls.map((c) => c.changes)).toEqual([{ name: "A" }]);
  });

  it("leaves nothing in storage, in the URL or in the console", async () => {
    const log = (["log", "info", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const { result } = mount();
    act(() => result.current.edit("company", { name: "SEGREDO" }));
    await wait();
    await call(0).reject();
    act(() => void result.current.flush());
    await call(1).resolve();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(window.location.href).not.toContain("SEGREDO");
    for (const spy of log) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
