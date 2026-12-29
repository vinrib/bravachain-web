"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertCircle,
  ArrowRight,
  Clock,
  FileText,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { featureFlags } from "@/lib/feature-flags";
import type { AsyncState } from "@/lib/hooks";
import type { KycState } from "@/lib/models";
import {
  identityToShow,
  sentSubmission,
  SITUATION_TONE,
  useCompanySituation,
  type CompanySituation,
  type SentSituation,
} from "@/lib/onboarding/company-situation";
import {
  companyTone,
  identityTone,
  verificationNotice,
  type CompanyStep,
  type CompanyVerificationState,
  type VerificationTone,
} from "@/lib/onboarding/company-verification";
import { formatDate } from "@/lib/onboarding/format-date";
import { VERIFICATION_PATH } from "@/lib/onboarding/registration-steps";
import { isLocked, submissionWords } from "@/lib/onboarding/submission";
import { HelpCenter } from "@/components/kyc/company-registration/situation";
import { kycStatusMeta } from "@/components/kyc/status-meta";
import {
  IdentityActions,
  useIdentityVerification,
  type IdentityVerification,
} from "@/components/kyc/verification-panel";
import {
  VerificationLoading,
  VerificationPageShell,
} from "@/components/kyc/verification-page-shell";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/state";

type IconType = React.ComponentType<{ className?: string }>;

const BADGE_BY_TONE: Record<VerificationTone, BadgeProps["variant"]> = {
  action: "warning",
  analysis: "info",
  rejected: "destructive",
  approved: "success",
};

const COMPANY_ICON: Record<CompanyStep, IconType> = {
  notStarted: AlertCircle,
  documentsPending: FileText,
  awaitingSubmission: Clock,
  inAnalysis: Clock,
  rejected: XCircle,
  approved: ShieldCheck,
};

const SITUATION_ICON: Record<SentSituation, IconType> = {
  enviando: Clock,
  em_analise: Clock,
  precisa_suporte: AlertCircle,
  precisa_corrigir: AlertCircle,
  recusado: XCircle,
  expirado: AlertCircle,
};

function StepCard({
  title,
  subtitle,
  badge,
  tone,
  Icon,
  children,
}: {
  title: string;
  subtitle: string;
  badge: string;
  tone: VerificationTone;
  Icon: IconType;
  children: React.ReactNode;
}) {
  return (
    <section>
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-foreground">{title}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>
            </div>
            <Badge variant={BADGE_BY_TONE[tone]} className="py-1">
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {badge}
            </Badge>
          </div>
          {children}
        </CardContent>
      </Card>
    </section>
  );
}

/**
 * /configuracoes/verificacao for COMPANY accounts: mirrors the two signals
 * Avenia decides (identity of the people responsible, and the company). The
 * account reads as released only when the API returned both as approved. With
 * the registration on, the company card follows what was sent from there.
 */
export function CompanyVerification({
  kyc,
  company,
}: {
  kyc: AsyncState<KycState>;
  company: CompanyVerificationState;
}) {
  const t = useTranslations("companyVerification");
  const identity = useIdentityVerification(kyc);
  const situation = useCompanySituation();
  const [requested, setRequested] = useState(false);
  const refreshing = kyc.loading || company.loading;
  const failed = Boolean(kyc.error) || company.error;

  function refresh() {
    setRequested(true);
    identity.reload();
    company.reload();
    situation.reload();
  }

  return (
    <>
      <CompanyVerificationContent
        identity={identity}
        company={company}
        situation={situation}
        failed={failed}
        refreshing={refreshing}
        onRefresh={refresh}
      />
      {/* Outside the content, which is swapped on failure: the region has to be
          there before its text changes, or screen readers skip it. */}
      <p role="status" aria-live="polite" className="sr-only">
        {requested && !refreshing && t(failed ? "refresh.failed" : "refresh.updated")}
      </p>
    </>
  );
}

function CompanyVerificationContent({
  identity,
  company,
  situation,
  failed,
  refreshing,
  onRefresh,
}: {
  identity: IdentityVerification;
  company: CompanyVerificationState;
  situation: CompanySituation;
  failed: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const t = useTranslations("companyVerification");
  const tFooter = useTranslations("enviar.footer");
  const tRegistration = useTranslations("companyRegistration");
  const locale = useLocale();

  if (failed) {
    return (
      <VerificationPageShell>
        <ErrorState message={t("error")} onRetry={onRefresh} />
      </VerificationPageShell>
    );
  }
  if (!company.data || situation.loading) return <VerificationLoading />;

  const { step, approvedAt, rejectedReason } = company.data;
  const identityStatus = identity.state?.status ?? "not_started";
  const identityApproved = identityStatus === "approved";
  const shownIdentity = identityToShow(
    identityStatus,
    situation.submission?.situacao ?? null,
    featureFlags.cadastroEmpresa,
  );
  const notice = verificationNotice(shownIdentity, step);
  const approvedOn = step === "approved" ? formatDate(approvedAt, locale) : null;
  const sent = sentSubmission(situation.submission, step);
  // Nothing of it can be filled in now: the registration only shows where it stands.
  const locked =
    step !== "approved" && situation.submission !== null && isLocked(situation.submission);
  // These three steps are how PENDING and RESUBMIT read here.
  const canRegister =
    featureFlags.cadastroEmpresa &&
    (step === "notStarted" || step === "documentsPending" || step === "awaitingSubmission");
  const sentTitle = sent && tRegistration(`situation.title.${sent.situacao}`);
  const words = sent && submissionWords(sent, locale);
  const toHelpCenter = sent?.situacao === "precisa_suporte" || words?.needsHelp;
  // Its title only says to talk to the help center, as the line below does.
  const onlyHelpCenter = sent?.situacao === "precisa_suporte" && !words?.message;

  const subtitle = !notice
    ? t("released.subtitle")
    : (sentTitle ??
      (identityApproved ? t(`company.${step}.subtitle`) : t(`notice.${notice.variant}`)));

  return (
    <VerificationPageShell
      title={notice ? t("blockedTitle") : t("released.title")}
      subtitle={subtitle}
    >
      <Card>
        <CardContent className="space-y-4 pt-6">
          <p className="text-sm text-foreground">{notice ? t("rule") : t("released.body")}</p>
          {!notice && (
            <Button asChild size="lg" className="w-full">
              <Link href="/">
                {t("released.action")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </CardContent>
      </Card>

      <StepCard
        title={t("identity.title")}
        subtitle={t("identity.subtitle")}
        badge={t(`identity.badge.${shownIdentity}`)}
        tone={identityTone(shownIdentity)}
        Icon={kycStatusMeta[shownIdentity].Icon}
      >
        <p className="text-sm text-muted-foreground">{t(`identity.${shownIdentity}`)}</p>
        {/* The link card's audience chip is 11px; this screen's minimum is 12px. */}
        <div className="space-y-4 empty:hidden [&_span.rounded-full]:text-xs">
          {/* Another attempt at Avenia could take the place of the registration. */}
          <IdentityActions identity={identity} canStart={!featureFlags.cadastroEmpresa} />
        </div>
      </StepCard>

      <StepCard
        title={t("company.title")}
        subtitle={t("company.subtitle")}
        badge={sent ? t(`situation.badge.${sent.situacao}`) : t(`company.${step}.badge`)}
        tone={sent ? SITUATION_TONE[sent.situacao] : companyTone(step)}
        Icon={sent ? SITUATION_ICON[sent.situacao] : COMPANY_ICON[step]}
      >
        {!onlyHelpCenter && (
          <p className="text-sm text-muted-foreground">
            {words ? (words.message ?? sentTitle) : t(`company.${step}.body`)}
          </p>
        )}
        {toHelpCenter && <HelpCenter />}

        {approvedOn && (
          <p className="text-sm text-muted-foreground">
            {t("company.approvedOn", { date: approvedOn })}
          </p>
        )}

        {step === "rejected" && (!sent || sent.situacao === "recusado") && rejectedReason && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
            <p className="font-semibold">{t("company.reasonTitle")}</p>
            <p className="mt-1 break-words">{rejectedReason}</p>
          </div>
        )}

        {locked || sent ? (
          <Button
            asChild
            variant={locked ? "secondary" : undefined}
            size="lg"
            className="w-full"
          >
            <Link href={`${VERIFICATION_PATH}/empresa`}>
              {t(locked ? "situation.view" : "situation.open")}
            </Link>
          </Button>
        ) : canRegister ? (
          <Button asChild size="lg" className="w-full">
            <Link href={`${VERIFICATION_PATH}/empresa`}>{tRegistration("entry")}</Link>
          </Button>
        ) : (
          identityApproved &&
          (step === "notStarted" || step === "documentsPending") && (
            <Button asChild size="lg" className="w-full">
              <Link href="/empresa">{t(`company.${step}.action`)}</Link>
            </Button>
          )
        )}

        {!sent && identityApproved && step === "inAnalysis" && (
          <Button
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw
              className={refreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              aria-hidden="true"
            />
            {t("company.inAnalysis.action")}
          </Button>
        )}
      </StepCard>

      <section>
        <h2 className="text-base font-semibold text-foreground">{t("howItWorks.title")}</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{t("howItWorks.step1")}</li>
          <li>{t("howItWorks.step2")}</li>
          <li>{t("howItWorks.step3")}</li>
        </ol>
      </section>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {tFooter("executedByAvenia")}
      </p>
    </VerificationPageShell>
  );
}
