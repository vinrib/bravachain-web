"use client";

import { useCallback, useEffect, useState } from "react";
import type { KycStatus } from "@bravachain/shared";
import { parseOnboardingStatus } from "@/lib/company/validate";
import { getOnboardingStatus } from "@/lib/onboarding/status";

/** Where the company step stands. Mirrors `GET /v1/onboarding/status`. */
export type CompanyStep =
  | "notStarted"
  | "documentsPending"
  | "awaitingSubmission"
  | "inAnalysis"
  | "rejected"
  | "approved";

export interface CompanyVerification {
  step: CompanyStep;
  approvedAt: string | null;
  rejectedReason: string | null;
}

/**
 * Reads the endpoint's body, or `null` when it cannot be trusted (unknown
 * status, missing lists). `null` is an error for the screens, never a state.
 */
export function companyVerificationFrom(raw: unknown): CompanyVerification | null {
  const parsed = parseOnboardingStatus(raw);
  if (!parsed) return null;
  const result = (step: CompanyStep): CompanyVerification => ({
    step,
    approvedAt: parsed.kybApprovedAt,
    rejectedReason: parsed.kybRejectedReason,
  });

  switch (parsed.kybStatus) {
    case "APPROVED":
      return result("approved");
    case "REJECTED":
      return result("rejected");
    case "SUBMITTED":
    case "UNDER_REVIEW":
      return result("inAnalysis");
    case "RESUBMIT":
      return result("documentsPending");
    case "PENDING": {
      // PENDING is split by the document lists, so both must really be there.
      const { documents, missingDocuments } = raw as Record<string, unknown>;
      if (!Array.isArray(documents) || !Array.isArray(missingDocuments)) return null;
      if (documents.length === 0) return result("notStarted");
      return result(missingDocuments.length > 0 ? "documentsPending" : "awaitingSubmission");
    }
  }
}

/** Who has to act next; drives the color of badges and of the notice. */
export type VerificationTone = "action" | "analysis" | "rejected" | "approved";

export function identityTone(status: KycStatus): VerificationTone {
  if (status === "approved" || status === "rejected") return status;
  return status === "under_review" ? "analysis" : "action";
}

export function companyTone(step: CompanyStep): VerificationTone {
  if (step === "approved" || step === "rejected") return step;
  return step === "inAnalysis" ? "analysis" : "action";
}

export type NoticeVariant =
  | "identity"
  | "company"
  | "companyInAnalysis"
  | "companyRejected"
  | "both";

/** The notice to show, or `null` when Avenia approved both steps. */
export function verificationNotice(
  identity: KycStatus,
  company: CompanyStep,
): { variant: NoticeVariant; tone: VerificationTone } | null {
  if (identity !== "approved") {
    return company === "approved"
      ? { variant: "identity", tone: identityTone(identity) }
      : { variant: "both", tone: "action" };
  }
  if (company === "approved") return null;
  const variant =
    company === "inAnalysis"
      ? "companyInAnalysis"
      : company === "rejected"
        ? "companyRejected"
        : "company";
  return { variant, tone: companyTone(company) };
}

export interface CompanyVerificationState {
  data: CompanyVerification | null;
  loading: boolean;
  error: boolean;
  reload: () => void;
}

/** Reads the company step. Pass `enabled` only for COMPANY accounts: while it
 *  is false nothing is requested. */
export function useCompanyVerification(enabled: boolean): CompanyVerificationState {
  const [nonce, setNonce] = useState(0);
  const [settled, setSettled] = useState<{
    nonce: number;
    data: CompanyVerification | null;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    getOnboardingStatus()
      .then(companyVerificationFrom)
      .catch(() => null)
      .then((data) => {
        if (active) setSettled({ nonce, data });
      });
    return () => {
      active = false;
    };
  }, [enabled, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const current = settled?.nonce === nonce;

  return {
    data: settled?.data ?? null,
    loading: enabled && !current,
    error: current && settled?.data === null,
    reload,
  };
}
