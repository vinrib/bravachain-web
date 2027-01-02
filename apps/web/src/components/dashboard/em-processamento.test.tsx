// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const getStatement = vi.hoisted(() => vi.fn());
vi.mock("@/lib/statement/api", () => ({ getStatement }));

import { EmProcessamento } from "./em-processamento";

afterEach(cleanup);

it("does not count a payment on hold, which has no amount yet", async () => {
  getStatement.mockResolvedValue({
    transactions: [
      { id: "a", status: "PROCESSING", amountBrl: 100 },
      { id: "held:1", status: "EM_ANALISE", amountBrl: 0 },
      { id: "b", status: "COMPLETED", amountBrl: 50 },
    ],
  });
  render(<EmProcessamento />);
  expect(await screen.findByText("1 pagamento em processamento")).toBeTruthy();
});
