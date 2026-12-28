"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight, CircleCheck } from "lucide-react";
import { ApiError } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Completeness, Person } from "@/lib/onboarding/dossier";
import { formatDate } from "@/lib/onboarding/format-date";
import { platformTerms, type PlatformTerms } from "@/lib/onboarding/public-links";
import {
  LEVEL_1_PREREQUISITE,
  stepOfItem,
  type RegistrationStep,
} from "@/lib/onboarding/registration-steps";
import {
  isComplete,
  missingToSend,
  sameItem,
  type MissingToSend,
} from "@/lib/onboarding/requirements";
import { isReturned, type AveniaTerms, type Submission } from "@/lib/onboarding/submission";
import { useAveniaTerms, type ReadState } from "@/lib/onboarding/use-dossier";
import { useSending, type SendingNotice, type Unsettled } from "@/lib/onboarding/use-sending";
import type { SubmissionState } from "@/lib/onboarding/use-submission";
import { ReviewSummary, type ReviewData } from "./review-summary";
import { ExternalLink, externalLinkClass, HelpCenter } from "./situation";
import { BLOCKED_ID, StepBar } from "./step-bar";

const cardClass = "flex flex-col gap-4 p-4 md:px-[22px] md:py-5";
const titleClass = "text-[17px] font-bold text-foreground";

/** "Revisão": what was filled in, what is missing, the terms and the sending. */
export function ReviewStep({
  data,
  today,
  completeness,
  fresh,
  submission,
  situation,
  invalid,
  needsSupport,
  busy,
  warning,
  settle,
  onNeedsSupport,
  onBusy,
  onGoTo,
  onFix,
  onBack,
  onSaveForLater,
}: {
  data: ReviewData;
  today: string;
  completeness: ReadState<Completeness>;
  /** The last completeness, only when nothing was stored after it. */
  fresh: Completeness | null;
  submission: SubmissionState;
  situation: Submission;
  /** Some field cannot be saved as it is. */
  invalid: boolean;
  /** Kept above, so that coming back to this step offers no new try. */
  needsSupport: boolean;
  busy: boolean;
  /** Of a step that could not be left. */
  warning: React.ReactNode;
  settle: () => Promise<Unsettled>;
  onNeedsSupport: () => void;
  onBusy: (busy: boolean) => void;
  onGoTo: (step: RegistrationStep) => void;
  /** Given when there is a field or a person to correct. */
  onFix?: () => void;
  onBack: () => void;
  onSaveForLater: () => void;
}) {
  const t = useTranslations("companyRegistration.review");
  const [declared, setDeclared] = useState(false);
  const [platformAccepted, setPlatformAccepted] = useState(false);
  const platform = platformTerms();

  // The terms only matter with everything filled in, and from then on.
  const [wantsTerms, setWantsTerms] = useState(false);
  if (fresh && isComplete(fresh) && !wantsTerms) setWantsTerms(true);
  const terms = useAveniaTerms(wantsTerms);

  const sending = useSending({
    submission,
    terms,
    settle,
    reloadCompleteness: completeness.reload,
    onSupport: onNeedsSupport,
    onBusy,
  });
  const { notice, task, acceptedVersion } = sending;

  // What the error of the API listed counts until the person leaves the step.
  const listed = fresh ? missingToSend(fresh) : [];
  const alsoMissing = (notice?.kind === "incomplete" && "items" in notice ? notice.items : [])
    .filter(
      (item) =>
        item.chave !== LEVEL_1_PREREQUISITE && !listed.some((other) => sameItem(item, other)),
    )
    .map((item): MissingToSend => ({ ...item, step: stepOfItem(item), rails: [] }));
  const missing = [...listed, ...alsoMissing];
  const complete = fresh !== null && isComplete(fresh) && missing.length === 0;

  const returned = isReturned(situation);
  const canSend = !needsSupport && (!returned || situation.podeReenviar);
  const accountNotReady =
    terms.failure instanceof ApiError && terms.failure.code === "account_not_ready";
  const toAccept =
    terms.data && terms.data.obrigatorio && !terms.data.aceito ? terms.data.versao : null;

  function blocker() {
    if (needsSupport) return null;
    if (!canSend) return t("blocked.notAgain");
    if (notice?.kind === "unknown") return t("blocked.situation");
    if (!complete) {
      if (fresh || missing.length > 0) return t("blocked.incomplete");
      return completeness.data || completeness.loading ? t("checking") : t("unknown");
    }
    if (invalid) return t("blocked.unsaved");
    if (!platform) return t("blocked.platformUnavailable");
    if (!declared) return t("blocked.declaration");
    if (!platformAccepted) return t("blocked.platform");
    if (terms.loading) return t("blocked.termsLoading");
    if (!terms.data) return t(accountNotReady ? "blocked.account" : "blocked.terms");
    if (toAccept !== null && acceptedVersion !== toAccept) return t("blocked.avenia");
    return null;
  }
  const blocked = blocker();

  return (
    <>
      <ReviewSummary data={data} today={today} busy={busy} onEdit={onGoTo} />

      <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-[18px]">
        <BeforeSending
          complete={complete}
          known={fresh !== null || missing.length > 0}
          failed={!completeness.data && !completeness.loading}
          missing={missing}
          people={data.people}
          busy={busy}
          onGoTo={onGoTo}
        />

        <Card className={cardClass}>
          <h2 className={titleClass}>{t("declarations")}</h2>
          <Consent checked={declared} disabled={busy} onChange={setDeclared}>
            {t("declaration")}
          </Consent>
          <PlatformConsent
            platform={platform}
            checked={platformAccepted}
            disabled={busy}
            onChange={setPlatformAccepted}
          />
          {needsSupport ? (
            <div role="alert" className="flex flex-col gap-1 text-sm text-foreground">
              <p>{t("account.support")}</p>
              <HelpCenter />
            </div>
          ) : (
            <AveniaConsent
              terms={terms}
              wanted={complete || terms.data !== null}
              accountNotReady={accountNotReady}
              checked={toAccept !== null && acceptedVersion === toAccept}
              busy={busy}
              preparing={task === "prepare"}
              onChange={(checked) => sending.setAcceptedVersion(checked ? toAccept : null)}
              onPrepare={sending.prepare}
            />
          )}
        </Card>
      </div>

      {notice && <Problem notice={notice} onFix={onFix} />}
      {warning}

      <StepBar busy={busy} blocked={task ? null : blocked} onBack={onBack} onSaveForLater={onSaveForLater}>
        {canSend &&
          (notice?.kind === "unknown" || task === "check" ? (
            <Button
              size="lg"
              className="order-1 px-5 text-[15px] md:order-none"
              disabled={busy}
              onClick={sending.check}
            >
              {t(task === "check" ? "checkingSituation" : "check")}
            </Button>
          ) : (
            <Button
              size="lg"
              className="order-1 px-5 text-[15px] md:order-none"
              disabled={busy || blocked !== null}
              aria-describedby={blocked && !task ? BLOCKED_ID : undefined}
              onClick={() => platform && sending.send(platform.version, toAccept, returned)}
            >
              {task === "send" ? t("sending") : t(returned ? "sendAgain" : "send")}
            </Button>
          ))}
      </StepBar>
    </>
  );
}

/** "Antes de enviar": in the words of the API, with the way to each item. */
function BeforeSending({
  complete,
  known,
  failed,
  missing,
  people,
  busy,
  onGoTo,
}: {
  complete: boolean;
  known: boolean;
  failed: boolean;
  missing: MissingToSend[];
  people: Person[];
  busy: boolean;
  onGoTo: (step: RegistrationStep) => void;
}) {
  const t = useTranslations("companyRegistration");

  function labelOf({ pessoaId, rotulo }: MissingToSend) {
    const person = people.find((item) => item.id === pessoaId);
    return person ? `${person.fields.fullName ?? t("people.noName")}: ${rotulo}` : rotulo;
  }

  return (
    <Card className={cardClass}>
      <h2 className={titleClass}>{t("review.before")}</h2>
      {!known && (
        <p className="text-sm text-muted-foreground">{t(failed ? "review.unknown" : "review.checking")}</p>
      )}
      {complete && (
        <div className="flex items-start gap-3 rounded-xl bg-[#e4f4ec] px-3.5 py-3 text-[#0a4a37] ring-1 ring-inset ring-[#bce3d0] dark:bg-[#0e2f24] dark:text-[#c9efdc] dark:ring-[#1e5a45]">
          <CircleCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-[15px] font-bold">{t("review.ready")}</p>
            <p className="mt-0.5 text-sm">{t("review.readyRails")}</p>
          </div>
        </div>
      )}
      {known && !complete && (
        <>
          <div>
            <h3 className="text-[15px] font-bold text-foreground">{t("review.missing")}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">{t("review.missingNote")}</p>
          </div>
          <ul aria-label={t("review.missing")} className="flex flex-col gap-2">
            {missing.map((item) => (
              <li key={`${item.chave} ${item.pessoaId ?? ""}`}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onGoTo(item.step)}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-xl bg-card px-3.5 py-2.5 text-left ring-1 ring-inset ring-muted-foreground/35 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  <span className="min-w-0 flex-1 break-words">
                    <span className="block text-sm font-semibold text-foreground">
                      {labelOf(item)}
                    </span>
                    {item.rails.length > 0 && (
                      <span className="block text-[13px] text-muted-foreground">
                        {t("review.neededFor", {
                          rails: item.rails.map((rail) => t(`review.rails.${rail}`)).join(", "),
                        })}
                      </span>
                    )}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function Consent({
  checked,
  disabled,
  onChange,
  children,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1 text-sm leading-relaxed text-foreground">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-[#0b6b4f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:accent-primary"
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

function PlatformConsent({
  platform,
  ...box
}: {
  platform: PlatformTerms | null;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const t = useTranslations("companyRegistration.review");
  if (!platform) {
    return <p className="text-sm font-medium text-foreground">{t("platformUnavailable")}</p>;
  }
  return (
    <div>
      <Consent {...box}>
        {t.rich("platform", {
          terms: (chunks) => <ExternalLink href={platform.termsUrl}>{chunks}</ExternalLink>,
          privacy: (chunks) => <ExternalLink href={platform.privacyUrl}>{chunks}</ExternalLink>,
        })}
      </Consent>
      <p className="pl-8 text-[13px] text-muted-foreground">
        {t("platformVersion", { version: platform.version })}
      </p>
    </div>
  );
}

/** The terms of Avenia: to be accepted, already accepted, or how to get to them. */
function AveniaConsent({
  terms,
  wanted,
  accountNotReady,
  checked,
  busy,
  preparing,
  onChange,
  onPrepare,
}: {
  terms: ReadState<AveniaTerms>;
  /** Whether the registration is complete enough to show them. */
  wanted: boolean;
  accountNotReady: boolean;
  checked: boolean;
  busy: boolean;
  preparing: boolean;
  onChange: (checked: boolean) => void;
  onPrepare: () => void;
}) {
  const t = useTranslations("companyRegistration");
  const locale = useLocale();
  const { data } = terms;
  const acceptedOn = formatDate(data?.aceitoEm ?? null, locale);
  const muted = "text-sm text-muted-foreground";

  if (!wanted) return <p className={muted}>{t("review.termsLater")}</p>;
  if (!data) {
    if (terms.loading || !terms.failure) {
      return (
        <p role="status" className={muted}>
          {t("review.termsLoading")}
        </p>
      );
    }
    if (accountNotReady) {
      return (
        <div className="flex flex-col items-start gap-3">
          <p className={muted}>{t("review.account.note")}</p>
          <Button variant="secondary" disabled={busy} onClick={onPrepare}>
            {t(preparing ? "review.account.preparing" : "review.account.action")}
          </Button>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className={muted}>{t("review.termsError")}</p>
        <Button variant="secondary" disabled={busy} onClick={terms.reload}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  if (!data.aceito && !data.obrigatorio) return null;

  return (
    <div>
      {data.aceito ? (
        <div className="text-sm">
          <h3 className="font-bold text-foreground">{t("review.aveniaTerms")}</h3>
          <p className="text-muted-foreground">
            {acceptedOn ? t("review.acceptedOn", { date: acceptedOn }) : t("review.accepted")}
          </p>
        </div>
      ) : (
        <Consent checked={checked} disabled={busy} onChange={onChange}>
          {t("review.avenia")}
        </Consent>
      )}
      <ol className={data.aceito ? "mt-1 text-sm" : "pl-8 text-sm"}>
        {data.documentos.map(({ ordem, nome, url }) => (
          <li key={`${ordem} ${url}`} className="break-words py-1">
            <ExternalLink href={url}>{nome}</ExternalLink>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Problem({ notice: { kind }, onFix }: { notice: SendingNotice; onFix?: () => void }) {
  const t = useTranslations("companyRegistration");
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-3.5 py-3 text-sm font-medium text-amber-900 ring-1 ring-inset ring-amber-300 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/40"
    >
      <p className="min-w-[200px] flex-1">{t(`review.problems.${kind}`)}</p>
      {kind === "unsaved" && onFix && <Button onClick={onFix}>{t("review.fix")}</Button>}
      {/* In another tab: this one has the boxes filled in. */}
      {kind === "expired" && (
        <a href="/login" target="_blank" rel="noopener" className={externalLinkClass}>
          {t("save.signIn")}
        </a>
      )}
    </div>
  );
}
