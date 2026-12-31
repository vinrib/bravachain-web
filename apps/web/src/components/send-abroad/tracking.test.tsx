// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import { fakeApi, json, PAYOUT } from "./fake-api";
import { Tracking } from "./tracking";

const t = pt.sendAbroad;
const DETAIL = "GET /v1/withdraw/swift/pay_1";

function start(over: Partial<typeof PAYOUT> = {}) {
  const api = fakeApi({ [DETAIL]: () => json({ ...PAYOUT, ...over }) });
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <Tracking id="pay_1" />
    </NextIntlClientProvider>,
  );
  return api;
}

let hidden = false;
function setHidden(value: boolean) {
  hidden = value;
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("tracking", () => {
  it.each(["PENDING", "FAILED", "RETURNED"] as const)(
    "shows the text of the API in %s",
    async (status) => {
      start({ status, message: `Texto da API para ${status}.` });
      expect(await screen.findByText(t.tracking[status])).toBeTruthy();
      expect(screen.getByText(`Texto da API para ${status}.`)).toBeTruthy();
    },
  );

  it("offers the receipt only when it is completed", async () => {
    for (const status of ["PENDING", "PROCESSING", "FAILED", "RETURNED"]) {
      start({ status });
      await screen.findByText("US$ 1.000,00");
      expect(screen.queryByRole("link", { name: t.tracking.receipt })).toBeNull();
      cleanup();
    }
    start({ status: "COMPLETED" });
    const receipt = await screen.findByRole("link", { name: t.tracking.receipt });
    expect(receipt.getAttribute("href")).toBe("/api/backend/v1/withdraw/swift/pay_1/receipt");
  });

  it("keeps asking while it is not over, and stops when it is", async () => {
    const api = start();
    await screen.findByText(t.tracking.PROCESSING);
    await wait(11_000);
    expect(api.to(DETAIL)).toHaveLength(2);
    api.routes[DETAIL] = () => json({ ...PAYOUT, status: "COMPLETED" });
    await wait(11_000);
    expect(await screen.findByText(t.tracking.COMPLETED)).toBeTruthy();
    await wait(60_000);
    expect(api.to(DETAIL)).toHaveLength(3);
  });

  it("pauses while the tab is hidden and asks again when it is back", async () => {
    const api = start();
    await screen.findByText(t.tracking.PROCESSING);
    setHidden(true);
    await wait(60_000);
    expect(api.to(DETAIL)).toHaveLength(1);
    setHidden(false);
    await waitFor(() => expect(api.to(DETAIL)).toHaveLength(2));
  });

  it("keeps the last status on the screen when it cannot update", async () => {
    const api = start();
    await screen.findByText(t.tracking.PROCESSING);
    api.routes[DETAIL] = () => json({}, 502);
    await wait(11_000);
    expect(await screen.findByText(t.tracking.stale)).toBeTruthy();
    expect(screen.getByText(t.tracking.PROCESSING)).toBeTruthy();
    api.routes[DETAIL] = () => json(PAYOUT);
    await wait(11_000);
    await waitFor(() => expect(screen.queryByText(t.tracking.stale)).toBeNull());
  });

  it("says that it does not exist, and that it is unavailable", async () => {
    const api = fakeApi({ [DETAIL]: () => json({ message: "Not found" }, 404) });
    const view = (id: string) => (
      <NextIntlClientProvider locale="pt" messages={pt}>
        <Tracking id={id} />
      </NextIntlClientProvider>
    );
    const { unmount } = render(view("pay_1"));
    expect(await screen.findByText(t.errors.notFound)).toBeTruthy();
    unmount();
    api.routes[DETAIL] = () => json({ code: "feature_disabled" }, 404);
    render(view("pay_1"));
    expect(await screen.findByText(t.entry.disabledTitle)).toBeTruthy();
  });
});
