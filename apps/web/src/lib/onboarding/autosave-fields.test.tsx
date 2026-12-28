// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { ApiError } from "@/lib/client-api";
import { AUTOSAVE_DELAY_MS, useAutosave } from "./autosave";

/** What happens to a field that cannot be saved, and to the good ones around it. */

interface Form {
  company: { cnpj: string | null; name: string | null; city: string | null; site: string | null };
  declarations: { reason: string | null };
}

const INITIAL: Form = {
  company: { cnpj: "OLD", name: "Nova", city: null, site: null },
  declarations: { reason: null },
};
const RAW = "PrismaClientKnownRequestError 12345678000195";

type Changes = Record<string, unknown>;

let sent: Changes[];
/** Decides the answer to a request; the default accepts everything. */
let answer: (changes: Changes) => Error | null;

const send = async (changes: Changes) => {
  sent.push(changes);
  const error = answer(changes);
  if (error) throw error;
  return {};
};
const SEND = { company: send, declarations: send };

const mount = (wrapper?: typeof StrictMode) =>
  renderHook(() => useAutosave<Form>(INITIAL, SEND), { wrapper });
const wait = (ms = AUTOSAVE_DELAY_MS) => act(() => vi.advanceTimersByTimeAsync(ms));
const refuses = (field: string, status = 400) => (changes: Changes) =>
  field in changes ? new ApiError(status, RAW) : null;

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  answer = () => null;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a registration that was already sent", () => {
  it("keeps what was typed to be sent later, and blames no field", async () => {
    const { result } = mount();
    answer = () => new ApiError(409, RAW, "dossier_locked");
    act(() => result.current.edit("company", { cnpj: "NEW", name: "A" }));
    await wait();
    expect(sent).toHaveLength(1);
    expect(result.current.problems.company).toEqual({});
    expect(result.current).toMatchObject({ status: "error", unsaved: true });
    expect(result.current.values.company).toMatchObject({ cnpj: "NEW", name: "A" });
    answer = () => null;
    await act(async () => void (await result.current.flush()));
    expect(sent[1]).toEqual({ cnpj: "NEW", name: "A" });
    expect(result.current.status).toBe("saved");
  });
});

describe("a field with an invalid format", () => {
  it("is kept as typed and never sent, while the others are saved", async () => {
    const { result } = mount();
    act(() => result.current.hold("company", "cnpj", "12.3"));
    act(() => result.current.edit("company", { name: "A" }));
    await wait();
    expect(sent).toEqual([{ name: "A" }]);
    expect(result.current.problems.company.cnpj).toEqual({ reason: "format", text: "12.3" });
    expect(result.current.values.company).toMatchObject({ cnpj: "OLD", name: "A" });
  });

  it("does not let the state say that everything is saved", async () => {
    const { result } = mount();
    act(() => result.current.hold("company", "cnpj", "12.3"));
    expect(result.current.status).toBe("invalid");
    act(() => result.current.edit("company", { name: "A" }));
    expect(result.current.status).toBe("saving");
    await wait();
    expect(result.current.status).toBe("invalid");
    expect(result.current.unsaved).toBe(true);
  });

  it("drops the earlier valid value still waiting to be sent", async () => {
    const { result } = mount();
    act(() => result.current.edit("company", { cnpj: "GOOD" }));
    act(() => result.current.hold("company", "cnpj", "GOO"));
    await wait();
    expect(sent).toEqual([]);
  });

  it("is saved once corrected", async () => {
    const { result } = mount();
    act(() => result.current.hold("company", "cnpj", "12.3"));
    act(() => result.current.edit("company", { cnpj: "GOOD" }));
    await wait();
    expect(sent).toEqual([{ cnpj: "GOOD" }]);
    expect(result.current.problems.company).toEqual({});
    expect(result.current.status).toBe("saved");
  });

  it("has nothing left to correct when the saved value is typed back", () => {
    const { result } = mount();
    act(() => result.current.hold("company", "cnpj", "OL"));
    act(() => result.current.edit("company", { cnpj: "OLD" }));
    expect(result.current.status).toBe("idle");
    expect(result.current.unsaved).toBe(false);
  });

  it("makes flush say that not everything was saved, after saving the rest", async () => {
    const { result } = mount();
    act(() => result.current.hold("company", "cnpj", "12.3"));
    act(() => result.current.edit("company", { name: "A" }));
    let ok: boolean | undefined;
    await act(async () => void (ok = await result.current.flush()));
    expect(ok).toBe(false);
    expect(sent).toEqual([{ name: "A" }]);
  });
});

describe("when the API refuses with 400", () => {
  it("saves the good fields and keeps the bad one on the screen", async () => {
    answer = refuses("city");
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A", city: "BAD", site: "a.com" }));
    await wait();
    const saved = sent.filter((changes) => !("city" in changes));
    expect(Object.assign({}, ...saved)).toEqual({ name: "A", site: "a.com" });
    expect(result.current.values.company).toMatchObject({ name: "A", city: "BAD", site: "a.com" });
    expect(result.current.problems.company).toEqual({ city: { reason: "refused" } });
    expect(result.current.status).toBe("invalid");
  });

  it("does not hold back the next edits, nor insist on the refused value", async () => {
    answer = refuses("city");
    const { result } = mount();
    act(() => result.current.edit("company", { city: "BAD" }));
    await wait();
    sent = [];
    act(() => result.current.edit("company", { name: "A" }));
    act(() => result.current.edit("declarations", { reason: "R" }));
    await wait();
    expect(sent).toEqual([{ name: "A" }, { reason: "R" }]);
  });

  it("keeps what was typed in the field after the request left", async () => {
    let refuse: (error: Error) => void = () => {};
    const { result } = renderHook(() =>
      useAutosave<Form>(INITIAL, {
        ...SEND,
        company: () => new Promise((_resolve, reject) => (refuse = reject)),
      }),
    );
    act(() => result.current.edit("company", { city: "BAD" }));
    await wait();
    act(() => result.current.edit("company", { city: "BETTER" }));
    await act(async () => refuse(new ApiError(400, RAW)));
    expect(result.current.values.company.city).toBe("BETTER");
    expect(result.current.problems.company).toEqual({});
  });

  it("requeues only what was not saved when the network drops in between", async () => {
    let requests = 0;
    answer = () => {
      requests += 1;
      if (requests === 1) return new ApiError(400, RAW);
      return requests === 3 ? new Error("network") : null;
    };
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A", city: "B" }));
    await wait();
    expect(result.current.status).toBe("error");
    expect(result.current.values.company).toMatchObject({ name: "A", city: "B" });
    sent = [];
    await act(async () => void (await result.current.flush()));
    expect(sent).toEqual([{ city: "B" }]);
    expect(result.current.status).toBe("saved");
  });
});

describe("why it failed", () => {
  it("marks only the CNPJ on a 409", async () => {
    answer = refuses("cnpj", 409);
    const { result } = mount();
    act(() => result.current.edit("company", { cnpj: "TAKEN", name: "A" }));
    await wait();
    expect(result.current.problems.company).toEqual({ cnpj: { reason: "conflict" } });
    expect(result.current.values.company).toMatchObject({ cnpj: "TAKEN", name: "A" });
    expect(sent.at(-1)).toEqual({ name: "A" });
  });

  it("tells an expired session apart, and keeps the text to send again", async () => {
    answer = () => new ApiError(401, RAW);
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A", city: "B" }));
    await wait();
    expect(result.current).toMatchObject({ status: "error", failure: "unauthorized" });
    expect(result.current.values.company).toMatchObject({ name: "A", city: "B" });
    expect(sent).toHaveLength(1);
    answer = () => null;
    await act(async () => void (await result.current.flush()));
    expect(sent[1]).toEqual({ name: "A", city: "B" });
    expect(result.current).toMatchObject({ status: "saved", failure: null });
  });

  it.each([new ApiError(500, RAW), new Error(RAW)])("says only that it failed for %s", async (e) => {
    answer = () => e;
    const { result } = mount();
    act(() => result.current.edit("company", { name: "A" }));
    await wait();
    expect(result.current).toMatchObject({ status: "error", failure: "unknown" });
  });

  it("never carries the body of the answer", async () => {
    for (const status of [400, 401, 409, 500]) {
      answer = refuses("cnpj", status);
      const { result, unmount } = mount();
      act(() => result.current.edit("company", { cnpj: "X" }));
      await wait();
      expect(JSON.stringify(result.current)).not.toContain("Prisma");
      unmount();
    }
  });
});

describe("in StrictMode", () => {
  it("sends nothing on mount and each edit once", async () => {
    const { result } = mount(StrictMode);
    await wait(60_000);
    expect(sent).toEqual([]);
    act(() => result.current.edit("company", { name: "A" }));
    await wait();
    expect(sent).toEqual([{ name: "A" }]);
    expect(result.current.status).toBe("saved");
  });

  it("still sends what is pending when the screen is left", () => {
    const { result, unmount } = mount(StrictMode);
    act(() => result.current.edit("company", { name: "A" }));
    unmount();
    expect(sent).toEqual([{ name: "A" }]);
  });
});
