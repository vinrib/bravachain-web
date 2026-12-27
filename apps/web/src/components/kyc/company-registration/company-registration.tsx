"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronLeft, Save } from "lucide-react";
import { useKycState } from "@/lib/hooks";
import { parseOnboardingStatus } from "@/lib/company/validate";
import { useAutosave, type AutosaveSenders } from "@/lib/onboarding/autosave";
import {
  isDossierDisabled,
  saveCompany,
  saveDeclarations,
  type Completeness,
  type CompanyFields,
  type DeclarationFields,
  type Dossier,
} from "@/lib/onboarding/dossier";
import {
  completedSteps,
  FILLED_STEPS_TOTAL,
  firstIncompleteStep,
  hasSavedData,
  previousStep,
  stepHref,
  VERIFICATION_PATH,
  type RegistrationStep,
} from "@/lib/onboarding/registration-steps";
import { useOnboardingStatus } from "@/lib/onboarding/status";
import {
  useDossier,
  useDossierCompleteness,
  type ReadState,
} from "@/lib/onboarding/use-dossier";
import { RegistrationFrame } from "@/components/kyc/company-registration/registration-frame";
import { RegistrationStart } from "@/components/kyc/company-registration/registration-start";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { ErrorState } from "@/components/ui/state";

/**
 * /configuracoes/verificacao/empresa. Opens only once the API said that this is
 * a company whose registration can still be edited; a failed read is an error on
 * the screen, never a permission.
 */
export function CompanyRegistration({ step }: { step: RegistrationStep }) {
  const router = useRouter();
  const kyc = useKycState();
  const onboarding = useOnboardingStatus();

  const kybStatus = parseOnboardingStatus(onboarding.data)?.kybStatus ?? null;
  const loading = kyc.loading || onboarding.loading;
  const failed = !loading && (kyc.error !== null || !kyc.data || !kybStatus);
  const editable =
    kyc.data?.accountKind === "COMPANY" && (kybStatus === "PENDING" || kybStatus === "RESUBMIT");
  const leave = !loading && !failed && !editable;

  useEffect(() => {
    if (leave) router.replace(VERIFICATION_PATH);
  }, [leave, router]);

  if (failed) {
    return (
      <LoadError
        onRetry={() => {
          kyc.reload();
          onboarding.reload();
        }}
      />
    );
  }
  if (loading || leave) return <Loading />;
  return <LoadedRegistration step={step} />;
}

function Loading() {
  const t = useTranslations("companyRegistration");
  return (
    <div role="status" className="flex h-48 items-center justify-center">
      <Spinner size="lg" />
      <span className="sr-only">{t("loading")}</span>
    </div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("companyRegistration");
  return <ErrorState message={t("loadError")} retryLabel={t("retry")} onRetry={onRetry} />;
}

function LoadedRegistration({ step }: { step: RegistrationStep }) {
  const t = useTranslations("companyRegistration");
  const dossier = useDossier();
  const completeness = useDossierCompleteness();

  if (isDossierDisabled(dossier.failure) || isDossierDisabled(completeness.failure)) {
    return (
      <Card className="flex flex-col items-center gap-4 p-8 text-center">
        <h1 className="font-serif text-lg font-bold text-foreground">{t("unavailable")}</h1>
        <Button asChild variant="secondary">
          <Link href={VERIFICATION_PATH}>{t("backToVerification")}</Link>
        </Button>
      </Card>
    );
  }
  // Re-reading the completeness must not take the form off the screen.
  if (dossier.loading || !completeness.started) return <Loading />;
  if (!dossier.data) return <LoadError onRetry={dossier.reload} />;
  return <Registration step={step} dossier={dossier.data} completeness={completeness} />;
}

/** Sections of the registration, one per PUT of the API. */
interface RegistrationForm {
  company: CompanyFields;
  declarations: DeclarationFields;
}

const SENDERS: AutosaveSenders<RegistrationForm> = {
  company: saveCompany,
  declarations: saveDeclarations,
};

function Registration({
  step,
  dossier,
  completeness,
}: {
  step: RegistrationStep;
  dossier: Dossier;
  completeness: ReadState<Completeness>;
}) {
  const t = useTranslations("companyRegistration");
  const router = useRouter();
  // Up here, and not in the steps, so that a step change keeps the queue.
  const autosave = useAutosave<RegistrationForm>(
    { company: dossier.empresa, declarations: dossier.declaracoes },
    SENDERS,
  );
  const [leaving, setLeaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);

  const { flush } = autosave;
  const { reload } = completeness;
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    heading.current?.focus();
    // Also covers the browser's back button, which does not go through `goTo`.
    void flush().then(reload);
  }, [step, flush, reload]);

  /** Leaves only once everything is saved; otherwise stays, with the error shown. */
  async function goTo(href: string) {
    setLeaving(true);
    const saved = await flush();
    setLeaving(false);
    if (saved) router.push(href);
  }

  const done = completedSteps(completeness.data);
  const started = hasSavedData(dossier) || autosave.status === "saved";
  const resumeAt = started && completeness.data ? firstIncompleteStep(completeness.data) : null;
  const isStart = step === "inicio";

  const saveForLater = (
    <Button
      variant="secondary"
      size="lg"
      className={isStart ? "px-5 text-[15px] md:hidden" : "px-5 text-[15px]"}
      disabled={leaving}
      onClick={() => goTo(VERIFICATION_PATH)}
    >
      <Save className="h-4 w-4" aria-hidden="true" />
      {t("actions.saveForLater")}
    </Button>
  );

  return (
    <RegistrationFrame
      step={step}
      done={done}
      headingRef={heading}
      title={isStart ? t("start.title") : t(`steps.${step}`)}
      subtitle={isStart ? t("start.subtitle") : undefined}
      companyName={autosave.values.company.razaoSocial}
      saveStatus={autosave.status}
      onRetrySave={() => void flush()}
      onRetryProgress={completeness.data || completeness.loading ? undefined : reload}
      busy={leaving}
      onStep={(target) => goTo(stepHref(target))}
    >
      {isStart ? (
        <RegistrationStart
          resume={resumeAt && { done: done.size, total: FILLED_STEPS_TOTAL }}
          busy={leaving}
          onResume={() => resumeAt && goTo(stepHref(resumeAt))}
        />
      ) : (
        <Card className="p-6 text-sm text-muted-foreground">{t("steps.unavailable")}</Card>
      )}

      <div className="flex flex-col gap-2 border-t border-border pt-3.5 md:flex-row md:items-center md:justify-between md:gap-3">
        {isStart ? (
          <Button
            size="lg"
            className="px-5 text-[15px] md:ml-auto"
            disabled={leaving}
            onClick={() => goTo(stepHref("empresa"))}
          >
            {t("actions.start")}
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="lg"
            className="px-5 text-[15px]"
            disabled={leaving}
            onClick={() => goTo(stepHref(previousStep(step)))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {t("actions.back")}
          </Button>
        )}
        {saveForLater}
      </div>
    </RegistrationFrame>
  );
}
