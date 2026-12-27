"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, Info, Save } from "lucide-react";
import { useKycState } from "@/lib/hooks";
import { parseOnboardingStatus } from "@/lib/company/validate";
import {
  useAutosave,
  type Autosave,
  type AutosaveSenders,
  type AutosaveSnapshot,
} from "@/lib/onboarding/autosave";
import {
  isDossierDisabled,
  saveCompany,
  saveDeclarations,
  type Completeness,
  type CompanyFields,
  type DeclarationFields,
  type Dossier,
} from "@/lib/onboarding/dossier";
import { todayInSaoPaulo } from "@/lib/onboarding/fields";
import {
  completedSteps,
  FILLED_STEPS_TOTAL,
  firstIncompleteStep,
  hasSavedData,
  nextStep,
  previousStep,
  REGISTRATION_STEPS,
  stepHref,
  VERIFICATION_PATH,
  type RegistrationStep,
} from "@/lib/onboarding/registration-steps";
import {
  ADDRESS_PARTS,
  companyBlocker,
  declarationsBlocker,
  DEFAULT_COUNTRY,
  missingLabels,
} from "@/lib/onboarding/requirements";
import { useOnboardingStatus } from "@/lib/onboarding/status";
import {
  useDossier,
  useDossierCompleteness,
  type ReadState,
} from "@/lib/onboarding/use-dossier";
import { ActivityStep } from "@/components/kyc/company-registration/activity-step";
import { CompanyStep } from "@/components/kyc/company-registration/company-step";
import {
  fieldId,
  type SectionForm,
} from "@/components/kyc/company-registration/registration-fields";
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
type Section = keyof RegistrationForm;

const SENDERS: AutosaveSenders<RegistrationForm> = {
  company: saveCompany,
  declarations: saveDeclarations,
};

/** Steps that can be filled in here, and what they save. */
const SECTION_OF: Partial<Record<RegistrationStep, Section>> = {
  empresa: "company",
  atividade: "declarations",
};
const STEP_OF: Record<Section, RegistrationStep> = {
  company: "empresa",
  declarations: "atividade",
};

interface UnsavedField {
  section: Section;
  field: string;
  incomplete: boolean;
}

function unsavedFields(problems: AutosaveSnapshot<RegistrationForm>["problems"]): UnsavedField[] {
  return (["company", "declarations"] as const).flatMap((section) =>
    Object.entries(problems[section]).map(([field, problem]) => ({
      section,
      field,
      incomplete: problem?.reason === "format",
    })),
  );
}

function sectionForm<K extends Section>(
  autosave: Autosave<RegistrationForm>,
  section: K,
  onChange: () => void,
): SectionForm<RegistrationForm[K]> {
  return {
    values: autosave.values[section],
    problems: autosave.problems[section],
    edit: (changes) => {
      onChange();
      autosave.edit(section, changes);
    },
    hold: (field, text) => {
      onChange();
      autosave.hold(section, field, text);
    },
  };
}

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
  const locale = useLocale();
  const router = useRouter();
  // Up here, and not in the steps, so that a step change keeps the queue.
  const autosave = useAutosave<RegistrationForm>(
    { company: dossier.empresa, declarations: dossier.declaracoes },
    SENDERS,
  );
  const [today] = useState(() => todayInSaoPaulo());
  const [leaving, setLeaving] = useState(false);
  /** Where the person was going when some field could not be saved. */
  const [stoppedAt, setStoppedAt] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);
  const fieldToFocus = useRef<string | null>(null);

  const { values, problems, status, flush } = autosave;
  const { reload } = completeness;
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    const field = fieldToFocus.current && document.getElementById(fieldId(fieldToFocus.current));
    fieldToFocus.current = null;
    (field || heading.current)?.focus();
    // Also covers the browser's back button, which does not go through `goTo`.
    void flush().then(reload);
  }, [step, flush, reload]);

  const section = SECTION_OF[step];
  const companyBlockedBy = companyBlocker(values.company, problems.company, today);
  const activityBlockedBy = declarationsBlocker(values.declarations, problems.declarations, locale);
  const blocked =
    (step === "empresa" && companyBlockedBy && t(`company.blocked.${companyBlockedBy as "cnpj"}`)) ||
    (step === "atividade" &&
      activityBlockedBy &&
      t(`activity.blocked.${activityBlockedBy as "openingReason"}`)) ||
    null;

  // With the step filled in, whether it is complete is up to the API.
  const answered = section !== undefined && blocked === null && status === "saved";
  useEffect(() => {
    if (answered) reload();
  }, [answered, reload]);

  function push(href: string) {
    setStoppedAt(null);
    router.push(href);
  }

  /** Leaves only once everything is saved; otherwise stays, with the reason shown. */
  async function goTo(href: string) {
    setStoppedAt(null);
    setLeaving(true);
    const saved = await flush();
    setLeaving(false);
    if (saved) return push(href);
    const now = autosave.current();
    if (now.status !== "invalid") return;
    // Another step keeps the fields of this one, but its warning would be late there.
    const lost = unsavedFields(now.problems).filter(
      (item) => href === VERIFICATION_PATH || item.section === section,
    );
    if (lost.length > 0) setStoppedAt(href);
    else push(href);
  }

  function correct({ section: of, field }: UnsavedField) {
    setStoppedAt(null);
    if (of === section) {
      document.getElementById(fieldId(field))?.focus();
    } else {
      fieldToFocus.current = field;
      router.push(stepHref(STEP_OF[of]));
    }
  }

  function goOn() {
    const { company } = values;
    // Shown as Brazil all along, and confirmed by going on.
    if (
      step === "empresa" &&
      company.addressCountry === null &&
      ADDRESS_PARTS.some((part) => company[part] !== null)
    ) {
      autosave.edit("company", { addressCountry: DEFAULT_COUNTRY });
    }
    void goTo(stepHref(nextStep(step)));
  }

  const done = completedSteps(completeness.data);
  const started =
    status === "saved" ||
    hasSavedData({ ...dossier, empresa: values.company, declaracoes: values.declarations });
  const resumeAt = started && completeness.data ? firstIncompleteStep(completeness.data) : null;
  const isStart = step === "inicio";

  const unsaved = unsavedFields(problems);
  const elsewhere = unsaved.every((item) => item.section !== section) ? unsaved[0] : undefined;
  const lost = unsaved.filter((item) => stoppedAt === VERIFICATION_PATH || item.section === section);

  // What the API still misses in the steps gone through. In this one, only when
  // nothing here is left to do and the reading is not older than the answers.
  const missing =
    completeness.loading || status === "saving"
      ? []
      : (["empresa", "atividade"] as const)
          .filter((item) =>
            item === step
              ? blocked === null
              : REGISTRATION_STEPS.indexOf(item) < REGISTRATION_STEPS.indexOf(step),
          )
          .map((item) => ({ step: item, labels: missingLabels(completeness.data, item) }))
          .filter(({ labels }) => labels.length > 0);

  const forget = () => setStoppedAt(null);
  const heads: Partial<Record<RegistrationStep, { title: string; subtitle: string }>> = {
    inicio: { title: t("start.title"), subtitle: t("start.subtitle") },
    empresa: { title: t("steps.empresa"), subtitle: t("company.subtitle") },
    atividade: { title: t("activity.title"), subtitle: t("activity.subtitle") },
  };

  return (
    <RegistrationFrame
      step={step}
      done={done}
      headingRef={heading}
      title={heads[step]?.title ?? t(`steps.${step}`)}
      subtitle={heads[step]?.subtitle}
      companyName={values.company.razaoSocial}
      saveStatus={status}
      saveFailure={autosave.failure}
      onRetrySave={() => void flush()}
      onGoToField={elsewhere && (() => correct(elsewhere))}
      onRetryProgress={completeness.data || completeness.loading ? undefined : reload}
      busy={leaving}
      onStep={(target) => goTo(stepHref(target))}
    >
      {isStart && (
        <RegistrationStart
          resume={resumeAt && { done: done.size, total: FILLED_STEPS_TOTAL }}
          busy={leaving}
          onResume={() => resumeAt && goTo(stepHref(resumeAt))}
        />
      )}
      {step === "empresa" && (
        <CompanyStep form={sectionForm(autosave, "company", forget)} today={today} />
      )}
      {step === "atividade" && <ActivityStep form={sectionForm(autosave, "declarations", forget)} />}
      {!isStart && !section && (
        <Card className="p-6 text-sm text-muted-foreground">{t("steps.unavailable")}</Card>
      )}

      {missing.length > 0 && (
        <div
          role="note"
          className="flex flex-col gap-2 rounded-xl bg-muted/40 px-3.5 py-3 text-sm text-muted-foreground ring-1 ring-inset ring-border"
        >
          {missing.map((item) => (
            <div key={item.step}>
              <p className="font-semibold text-foreground">
                {t("missing", { step: t(`steps.${item.step}`) })}
              </p>
              <ul className="mt-0.5 list-disc pl-5">
                {item.labels.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {stoppedAt && lost.length > 0 && status === "invalid" && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-3.5 py-3 text-sm font-medium text-amber-900 ring-1 ring-inset ring-amber-300 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/40"
        >
          <p className="min-w-[200px] flex-1">
            {t(lost.every((item) => item.incomplete) ? "leave.incomplete" : "leave.notSaved", {
              count: lost.length,
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => correct(lost[0]!)}>{t("leave.fix")}</Button>
            <Button variant="secondary" onClick={() => push(stoppedAt)}>
              {t("leave.anyway")}
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-border pt-3.5 md:flex-row md:items-center md:gap-3">
        {!isStart && (
          <Button
            variant="secondary"
            size="lg"
            className="order-last px-5 text-[15px] md:order-none"
            disabled={leaving}
            onClick={() => goTo(stepHref(previousStep(step)))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {t("actions.back")}
          </Button>
        )}
        {blocked && (
          <p
            id="cadastro-blocked"
            className="flex min-w-0 items-start gap-2 text-sm text-muted-foreground md:flex-1"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{blocked}</span>
          </p>
        )}
        <Button
          variant="secondary"
          size="lg"
          className={
            isStart
              ? "order-2 px-5 text-[15px] md:hidden"
              : "order-2 px-5 text-[15px] md:order-none md:ml-auto"
          }
          disabled={leaving}
          onClick={() => goTo(VERIFICATION_PATH)}
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          {t("actions.saveForLater")}
        </Button>
        {isStart && (
          <Button
            size="lg"
            className="px-5 text-[15px] md:ml-auto"
            disabled={leaving}
            onClick={() => goTo(stepHref("empresa"))}
          >
            {t("actions.start")}
          </Button>
        )}
        {section && (
          <Button
            size="lg"
            className="order-1 px-5 text-[15px] md:order-none"
            disabled={leaving || blocked !== null}
            aria-describedby={blocked ? "cadastro-blocked" : undefined}
            onClick={goOn}
          >
            {t("actions.continue")}
          </Button>
        )}
      </div>
    </RegistrationFrame>
  );
}
