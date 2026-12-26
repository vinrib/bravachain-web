// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import pt from "@/locales/pt.json";
import { ApiError } from "@/lib/client-api";

const apiFetchMock = vi.fn();
vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetchMock(...args) };
});

import KycRetornoPage from "./page";

const DOC = {
  id: "d1",
  type: "CONTRATO_SOCIAL",
  fileName: "contrato.pdf",
  fileSizeKb: 10,
  uploadedAt: "2026-10-12T14:00:00Z",
};
const onboarding = (kybStatus: string, extra: Record<string, unknown> = {}) => ({
  kybStatus,
  kybSubmittedAt: null,
  kybApprovedAt: null,
  kybRejectedReason: null,
  documents: [],
  missingDocuments: ["CONTRATO_SOCIAL"],
  ...extra,
});

const NEVER = new Promise(() => {});

async function open(kyc: unknown, company: unknown = onboarding("APPROVED")) {
  apiFetchMock.mockImplementation((path: string) => {
    const value = path === "/kyc/status" ? kyc : company;
    return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
  });
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <KycRetornoPage />
    </NextIntlClientProvider>,
  );
  // Lets both reads and the renders between them settle.
  await act(async () => void (await new Promise((done) => setTimeout(done, 0))));
  await act(async () => void (await new Promise((done) => setTimeout(done, 0))));
}

const companyReads = () =>
  apiFetchMock.mock.calls.filter(([path]) => path === "/v1/onboarding/status").length;
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const bodyText = () => document.body.textContent ?? "";
const companyLink = () => screen.queryByRole("link", { name: "Ver verificação da empresa" });
const withdrawLink = () => screen.queryByRole("link", { name: "Fazer um saque" });

const APPROVED_COMPANY = { localKycStatus: "APPROVED", accountType: "COMPANY" };
const CLAIMS = /saque|envio|acesso|empresa foi verificada/i;

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("return page, identity approved", () => {
  it.each([
    ["not started", onboarding("PENDING")],
    ["documents pending", onboarding("PENDING", { documents: [DOC] })],
    ["awaiting submission", onboarding("PENDING", { documents: [DOC], missingDocuments: [] })],
    ["submitted", onboarding("SUBMITTED")],
    ["under review", onboarding("UNDER_REVIEW")],
    ["resubmit", onboarding("RESUBMIT")],
    ["rejected", onboarding("REJECTED")],
  ])("A: company %s", async (_label, company) => {
    await open(APPROVED_COMPANY, company);

    expect(title()).toBe("Identidade aprovada");
    expect(screen.getByText("Falta a empresa")).toBeTruthy();
    expect(
      screen.getByText(
        "A Avenia aprovou a identidade dos responsáveis. A verificação da empresa ainda não foi concluída.",
      ),
    ).toBeTruthy();
    expect(companyLink()?.getAttribute("href")).toBe("/configuracoes/verificacao");
    expect(bodyText()).not.toMatch(CLAIMS);
  });

  it("B: company approved too", async () => {
    await open(APPROVED_COMPANY, onboarding("APPROVED"));

    expect(title()).toBe("Verificação aprovada");
    expect(screen.getByText("Aprovado")).toBeTruthy();
    expect(
      screen.getByText(
        "A Avenia aprovou as duas etapas: a identidade dos responsáveis e a verificação da empresa. Saques via Pix estão disponíveis.",
      ),
    ).toBeTruthy();
    expect(withdrawLink()).toBeTruthy();
    expect(companyLink()).toBeNull();
    expect(companyReads()).toBe(1);
  });

  it("C: individual account, without asking for the company status", async () => {
    await open({ localKycStatus: "APPROVED", accountType: "INDIVIDUAL" });

    expect(title()).toBe("Verificação aprovada");
    expect(screen.getByText("Aprovado")).toBeTruthy();
    expect(
      screen.getByText(
        "A Avenia aprovou a sua verificação de identidade. Saques via Pix estão disponíveis.",
      ),
    ).toBeTruthy();
    expect(withdrawLink()).toBeTruthy();
    expect(companyLink()).toBeNull();
    expect(companyReads()).toBe(0);
  });

  it.each([
    ["absent", {}],
    ["null", { accountType: null }],
    ["unrecognized", { accountType: "SOMETHING" }],
  ])("D: account type %s claims nothing beyond the identity", async (_label, type) => {
    await open({ localKycStatus: "APPROVED", ...type });

    expect(title()).toBe("Identidade aprovada");
    expect(screen.getByText("Aprovado")).toBeTruthy();
    expect(screen.getByText("A Avenia aprovou a verificação de identidade.")).toBeTruthy();
    expect(bodyText()).not.toMatch(CLAIMS);
    expect(companyLink()).toBeNull();
    expect(companyReads()).toBe(0);
  });

  it.each([
    ["is loading", NEVER],
    ["fails to load", new ApiError(500, "PrismaClientKnownRequestError")],
    ["is unreadable", onboarding("SOMETHING_ELSE")],
  ])("D: company status %s", async (_label, company) => {
    await open(APPROVED_COMPANY, company);

    expect(title()).toBe("Identidade aprovada");
    expect(screen.getByText("Aprovado")).toBeTruthy();
    expect(screen.getByText("A Avenia aprovou a verificação de identidade.")).toBeTruthy();
    expect(companyLink()?.getAttribute("href")).toBe("/configuracoes/verificacao");
    expect(bodyText()).not.toMatch(CLAIMS);
    expect(bodyText()).not.toContain("Prisma");
  });
});

describe("return page, identity not approved", () => {
  it.each([
    ["PENDING", "Verificação pendente"],
    ["PENDING_REVIEW", "Verificação em análise"],
    ["REJECTED", "Verificação não aprovada"],
    ["NOT_SUBMITTED", "Verificação necessária"],
  ])("%s keeps its text and never asks for the company status", async (localKycStatus, text) => {
    await open({ localKycStatus, accountType: "COMPANY" });

    expect(title()).toBe(text);
    expect(companyReads()).toBe(0);
  });
});
