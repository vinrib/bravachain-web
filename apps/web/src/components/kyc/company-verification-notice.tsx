"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, ArrowRight, Clock, XCircle } from "lucide-react";
import type { KycStatus } from "@bravachain/shared";
import { featureFlags } from "@/lib/feature-flags";
import {
  identityToShow,
  sentSubmission,
  SITUATION_TONE,
  useCompanySituation,
} from "@/lib/onboarding/company-situation";
import {
  verificationNotice,
  type CompanyVerificationState,
} from "@/lib/onboarding/company-verification";
import { submissionWords } from "@/lib/onboarding/submission";
import { cn } from "@/lib/utils";

const TONES = {
  action: {
    Icon: AlertCircle,
    className:
      "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100",
  },
  analysis: {
    Icon: Clock,
    className:
      "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100",
  },
  rejected: {
    Icon: XCircle,
    className:
      "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100",
  },
  unavailable: {
    Icon: AlertCircle,
    className: "border-border bg-card text-foreground",
  },
} as const;

/**
 * "Withdraw and send are not available yet" notice for COMPANY accounts, shared
 * by the dashboard and the withdrawal page. Only mirrors the two signals the
 * API returns, and what it says of a registration already sent; renders nothing
 * once Avenia approved both.
 */
export function CompanyVerificationNotice({
  identity,
  company,
}: {
  identity: KycStatus;
  company: CompanyVerificationState;
}) {
  const t = useTranslations("companyVerification");
  const tRegistration = useTranslations("companyRegistration");
  const locale = useLocale();
  const situation = useCompanySituation();

  if (!company.error && !company.data) return null;
  const shownIdentity = identityToShow(
    identity,
    situation.submission?.situacao ?? null,
    featureFlags.cadastroEmpresa,
  );
  const notice = company.data ? verificationNotice(shownIdentity, company.data.step) : null;
  if (company.data && !notice) return null;
  if (notice && situation.loading) return null;

  const sent = company.data && sentSubmission(situation.submission, company.data.step);
  const words = sent && submissionWords(sent, locale);
  const noticeTone = sent ? SITUATION_TONE[sent.situacao] : notice?.tone;
  const tone = noticeTone && noticeTone !== "approved" ? noticeTone : "unavailable";
  const { Icon, className } = TONES[tone];

  return (
    <div
      role="status"
      data-tone={tone}
      className={cn(
        "flex flex-col gap-1 rounded-2xl border px-4 py-3 md:flex-row md:items-center md:gap-4",
        className,
      )}
    >
      <div className="flex flex-1 items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p className="text-sm">
          {notice ? (
            <>
              <strong className="font-semibold">{t("notice.prefix")}</strong>{" "}
              {sent
                ? (words?.message ?? `${tRegistration(`situation.title.${sent.situacao}`)}.`)
                : t(`notice.${notice.variant}`)}
              {/* Plain text: the notice has its own link, to the page that has this one. */}
              {words?.needsHelp && (
                <> {tRegistration.rich("help.talk", { help: (chunks) => chunks })}</>
              )}
            </>
          ) : (
            t("error")
          )}
        </p>
      </div>
      <Link
        href="/configuracoes/verificacao"
        className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 self-start rounded-lg pl-8 text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current md:self-auto md:px-2"
      >
        {t("notice.link")}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
