"use client";

import { useState } from "react";
import { useKycState } from "@/lib/hooks";
import { companyVerificationState } from "@/lib/onboarding/company-verification";
import { useOnboardingStatus } from "@/lib/onboarding/status";
import { CompanyVerification } from "@/components/kyc/company-verification";
import { OnboardingDocuments } from "@/components/kyc/onboarding-documents";
import { VerificationPanel } from "@/components/kyc/verification-panel";
import {
  VerificationLoading,
  VerificationPageShell,
} from "@/components/kyc/verification-page-shell";

/**
 * Picks the screen by the account type the API returned. Anything other than an
 * explicit COMPANY (individual, null, absent, failed read) gets the original
 * cards. They mount only after the first read settles, because mounting them
 * consumes the one-shot signup links.
 *
 * Every account type needs both reads, so they start together here instead of
 * the second one waiting for the account type.
 */
export function VerificationScreen() {
  const kyc = useKycState();
  const onboarding = useOnboardingStatus();
  const [settled, setSettled] = useState(false);
  if (!settled && !kyc.loading) setSettled(true);

  if (!settled) return <VerificationLoading />;
  if (kyc.data?.accountKind === "COMPANY") {
    return <CompanyVerification kyc={kyc} company={companyVerificationState(onboarding)} />;
  }

  return (
    <VerificationPageShell>
      <OnboardingDocuments onboarding={onboarding} />
      <VerificationPanel kyc={kyc} />
    </VerificationPageShell>
  );
}
