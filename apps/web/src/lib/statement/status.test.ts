import { describe, it, expect } from "vitest";
import { statementStatusView } from "./status";

describe("statementStatusView — exact PR #56 enum", () => {
  it("COMPLETED → Histórico (final)", () => {
    const v = statementStatusView("COMPLETED");
    expect(v).toEqual({ label: "Concluído", tone: "success", final: true });
  });

  it("FAILED → Histórico (final)", () => {
    const v = statementStatusView("FAILED");
    expect(v).toEqual({ label: "Falhou", tone: "error", final: true });
  });

  it("PROCESSING → Em andamento", () => {
    const v = statementStatusView("PROCESSING");
    expect(v).toEqual({ label: "Em processamento", tone: "processing", final: false });
  });

  it("PENDING → Em andamento (Em processamento)", () => {
    const v = statementStatusView("PENDING");
    expect(v).toEqual({ label: "Em processamento", tone: "review", final: false });
  });
});

describe("statementStatusView — payment on hold", () => {
  it("EM_ANALISE → Em andamento (Em análise)", () => {
    expect(statementStatusView("EM_ANALISE")).toEqual({
      label: "Em análise",
      tone: "review",
      final: false,
    });
  });
});

describe("statementStatusView — what it does not know is never concluded", () => {
  it.each([
    "",
    "SOMETHING_NEW",
    "RETURNED",
    // These only look like a concluded status.
    "INCOMPLETE",
    "NOT_COMPLETED",
    "UNPAID",
    "UNSETTLED",
    "UNSUCCESSFUL",
  ])("%j stays in Em andamento", (raw) => {
    expect(statementStatusView(raw)).toEqual({
      label: "Em processamento",
      tone: "neutral",
      final: false,
    });
  });

  it.each(["COMPLETED", "CONCLUIDO", "SETTLED", "DONE", "PAID", "SUCCESS"])(
    "%s is concluded",
    (raw) => {
      expect(statementStatusView(raw)).toEqual({ label: "Concluído", tone: "success", final: true });
    },
  );
});

describe("statementStatusView — backward compatible (pre-PR#56 strings)", () => {
  it("still classifies legacy substrings", () => {
    expect(statementStatusView("SETTLED").final).toBe(true);
    expect(statementStatusView("CANCELLED")).toEqual({
      label: "Falhou",
      tone: "error",
      final: true,
    });
    expect(statementStatusView("UNDER_REVIEW")).toEqual({
      label: "Em processamento",
      tone: "review",
      final: false,
    });
    expect(statementStatusView("CONFIRMING")).toEqual({
      label: "Em processamento",
      tone: "processing",
      final: false,
    });
  });
});
