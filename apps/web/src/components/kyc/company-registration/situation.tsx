"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Clock, LifeBuoy, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/onboarding/format-date";
import { helpCenterUrl } from "@/lib/onboarding/public-links";
import { VERIFICATION_PATH } from "@/lib/onboarding/registration-steps";
import {
  submissionWords,
  type LockedSituation,
  type Submission,
} from "@/lib/onboarding/submission";

export const externalLinkClass =
  "rounded font-semibold text-[#0b6b4f] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary";

/** A page out of the platform, always in a new tab. */
export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={externalLinkClass}>
      {children}
    </a>
  );
}

/** Only a link when there is an address for it. */
export function HelpCenter() {
  const t = useTranslations("companyRegistration.help");
  const url = helpCenterUrl();
  return (
    <p className="text-sm">
      {t.rich("talk", {
        help: (chunks) => (url ? <ExternalLink href={url}>{chunks}</ExternalLink> : chunks),
      })}
    </p>
  );
}

const ICONS: Record<LockedSituation, React.ComponentType<{ className?: string }>> = {
  enviando: Clock,
  em_analise: Clock,
  precisa_suporte: LifeBuoy,
  aprovado: ShieldCheck,
};

/** In place of the registration, while nothing of it can be changed. */
export function SituationCard({
  submission,
  notSaved = false,
  focus = false,
}: {
  submission: Submission & { situacao: LockedSituation };
  /** Something typed was refused because the registration had been sent. */
  notSaved?: boolean;
  /** When it takes the place of what had the focus. */
  focus?: boolean;
}) {
  const t = useTranslations("companyRegistration");
  const locale = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const { situacao, atualizadoEm } = submission;
  const { message } = submissionWords(submission, locale);
  const date = formatDate(atualizadoEm, locale);
  const Icon = ICONS[situacao];

  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Card className="flex flex-col items-start gap-4 p-5 md:p-8">
        <Icon className="h-8 w-8 text-[#0b6b4f] dark:text-primary" aria-hidden="true" />
        {/* The situation may change while the card is on the screen. */}
        <div aria-live="polite" className="flex min-w-0 flex-col gap-2">
          <h1
            ref={heading}
            tabIndex={-1}
            className="font-serif text-[19px] font-bold text-foreground focus:outline-none md:text-[26px]"
          >
            {t(`situation.title.${situacao}`)}
          </h1>
          {message && <p className="break-words text-[15px] text-foreground">{message}</p>}
          {date && (
            <p className="text-sm text-muted-foreground">{t("situation.updatedOn", { date })}</p>
          )}
        </div>
        {situacao === "precisa_suporte" && <HelpCenter />}
        <Button asChild variant="secondary">
          <Link href={VERIFICATION_PATH}>{t("backToVerification")}</Link>
        </Button>
      </Card>
      {notSaved && (
        <p
          role="alert"
          className="rounded-xl bg-amber-50 px-3.5 py-3 text-sm font-medium text-amber-900 ring-1 ring-inset ring-amber-300 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/40"
        >
          {t("situation.notSaved")}
        </p>
      )}
    </div>
  );
}

/** Above the steps, after Avenia gave the registration back. */
export function SituationBanner({
  submission,
}: {
  submission: Submission & { situacao: "precisa_corrigir" | "recusado" | "expirado" };
}) {
  const t = useTranslations("companyRegistration.situation");
  const { message } = submissionWords(submission, useLocale());
  return (
    <section
      role="status"
      className="flex items-start gap-3 rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-300 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/40"
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="font-bold">{t(`title.${submission.situacao}`)}</h2>
        {message && <p className="break-words">{message}</p>}
        {!submission.podeReenviar && <HelpCenter />}
      </div>
    </section>
  );
}
