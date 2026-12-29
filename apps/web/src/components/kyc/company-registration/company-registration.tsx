"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useKycState } from "@/lib/hooks";
import { useLeaveGuard, type Destination } from "@/lib/leave-guard";
import { parseOnboardingStatus } from "@/lib/company/validate";
import {
  useAutosave,
  type Autosave,
  type AutosaveSenders,
  type AutosaveSnapshot,
} from "@/lib/onboarding/autosave";
import {
  uploadsUnderWay,
  useCompanyDocuments,
  type UploadsUnderWay,
} from "@/lib/onboarding/company-documents";
import {
  isDossierDisabled,
  onDossierLocked,
  saveCompany,
  saveDeclarations,
  writesSettled,
  type Completeness,
  type CompanyFields,
  type DeclarationFields,
  type Dossier,
} from "@/lib/onboarding/dossier";
import { todayInSaoPaulo } from "@/lib/onboarding/fields";
import { COMPANY_FILE_TYPES } from "@/lib/onboarding/files";
import { fieldToCorrect, isMalformed, usePeople } from "@/lib/onboarding/people";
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
  missingOfNoOne,
  missingOfPeople,
} from "@/lib/onboarding/requirements";
import { useOnboardingStatus } from "@/lib/onboarding/status";
import { isLocked, isReturned, type Submission } from "@/lib/onboarding/submission";
import {
  useDossier,
  useDossierCompleteness,
  type ReadState,
} from "@/lib/onboarding/use-dossier";
import type { Unsettled } from "@/lib/onboarding/use-sending";
import { useSubmission, type SubmissionState } from "@/lib/onboarding/use-submission";
import { ActivityStep } from "@/components/kyc/company-registration/activity-step";
import { CompanyStep } from "@/components/kyc/company-registration/company-step";
import { DocumentsStep } from "@/components/kyc/company-registration/documents-step";
import { PeopleStep } from "@/components/kyc/company-registration/people-step";
import { focusPersonField } from "@/components/kyc/company-registration/person-form";
import {
  fieldId,
  type SectionForm,
} from "@/components/kyc/company-registration/registration-fields";
import { RegistrationFrame } from "@/components/kyc/company-registration/registration-frame";
import { RegistrationStart } from "@/components/kyc/company-registration/registration-start";
import { ReviewStep } from "@/components/kyc/company-registration/review-step";
import { SituationBanner, SituationCard } from "@/components/kyc/company-registration/situation";
import { BLOCKED_ID, StepBar } from "@/components/kyc/company-registration/step-bar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { ErrorState } from "@/components/ui/state";
import { cn } from "@/lib/utils";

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
  const leave = !loading && !failed && kyc.data?.accountKind !== "COMPANY";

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
  return (
    <CompanyGate step={step} canStart={kybStatus === "PENDING" || kybStatus === "RESUBMIT"} />
  );
}

/**
 * Where the submission stands decides what opens: the steps, or only the card.
 * The company status only counts while nothing was sent from here.
 */
function CompanyGate({ step, canStart }: { step: RegistrationStep; canStart: boolean }) {
  const router = useRouter();
  const submission = useSubmission();
  const { data: situation, failure, read } = submission;

  const opens =
    situation !== null &&
    (isReturned(situation) || (situation.situacao === "nao_enviado" && canStart));
  // Once open it stays, even when it locks: what was typed is in there.
  const [opened, setOpened] = useState(false);
  if (opens && !opened) setOpened(true);
  const leave = situation?.situacao === "nao_enviado" && !opens && !opened;

  useEffect(() => {
    if (leave) router.replace(VERIFICATION_PATH);
  }, [leave, router]);

  // Sent from another tab, or another device.
  useEffect(() => onDossierLocked(() => void read()), [read]);

  if (isDossierDisabled(failure)) return <Unavailable />;
  if (!situation) return failure ? <LoadError onRetry={() => void read()} /> : <Loading />;
  if (opens || opened) {
    return <LoadedRegistration step={step} submission={submission} situation={situation} />;
  }
  return isLocked(situation) ? <SituationCard submission={situation} /> : <Loading />;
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

function Unavailable() {
  const t = useTranslations("companyRegistration");
  return (
    <Card className="flex flex-col items-center gap-4 p-8 text-center">
      <h1 className="font-serif text-lg font-bold text-foreground">{t("unavailable")}</h1>
      <Button asChild variant="secondary">
        <Link href={VERIFICATION_PATH}>{t("backToVerification")}</Link>
      </Button>
    </Card>
  );
}

function LoadedRegistration({
  step,
  submission,
  situation,
}: {
  step: RegistrationStep;
  submission: SubmissionState;
  situation: Submission;
}) {
  // Before the reading starts: what is stored during it may not come in the answer.
  const [earlierUploads] = useState(uploadsUnderWay);
  const dossier = useDossier();
  const completeness = useDossierCompleteness();

  if (isDossierDisabled(dossier.failure) || isDossierDisabled(completeness.failure)) {
    return <Unavailable />;
  }
  // Re-reading the completeness must not take the form off the screen.
  if (dossier.loading || !completeness.started) return <Loading />;
  if (!dossier.data) return <LoadError onRetry={dossier.reload} />;
  return (
    <Registration
      step={step}
      dossier={dossier.data}
      completeness={completeness}
      earlierUploads={earlierUploads}
      submission={submission}
      situation={situation}
    />
  );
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

interface Stop {
  to: Destination;
  /** By a menu, which has no other way out when the saving fails. */
  byMenu: boolean;
}

/** Another step keeps what was typed; any other place loses it. */
const leavesRegistration = (to: Destination) =>
  typeof to !== "string" || !to.startsWith(`${VERIFICATION_PATH}/empresa`);

/** Stands for the open person among the fields to focus. */
const PERSON = "person";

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

/**
 * When to read the completeness again: once for all that was stored, and only
 * at the end while the step is changing.
 */
function createReading(reload: () => void) {
  /** Something changed since it was last asked for. */
  let owed = false;
  let waiting = false;
  const now = () => {
    owed = false;
    waiting = false;
    reload();
  };
  const ifOwed = () => {
    if (owed && !waiting) now();
  };
  return {
    now,
    ifOwed,
    edited: () => {
      owed = true;
      waiting = false;
    },
    stored: () => {
      owed = true;
      ifOwed();
    },
    wait: () => {
      waiting = true;
    },
    stopWaiting: () => {
      waiting = false;
    },
  };
}

function Registration({
  step,
  dossier,
  completeness,
  earlierUploads,
  submission,
  situation,
}: {
  step: RegistrationStep;
  dossier: Dossier;
  completeness: ReadState<Completeness>;
  /** Uploads that a screen already left had on their way. */
  earlierUploads: UploadsUnderWay;
  submission: SubmissionState;
  /** The last one read. */
  situation: Submission;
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
  const [stoppedAt, setStoppedAt] = useState<Stop | null>(null);
  const warningBox = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);
  const fieldToFocus = useRef<string | null>(null);

  const { values, problems, status, flush } = autosave;
  const { reload } = completeness;
  const [reading] = useState(() => createReading(reload));
  const people = usePeople(dossier.pessoas, reading.stored);
  const { draft, actions } = people;
  const documents = useCompanyDocuments(dossier.documentosEmpresa, earlierUploads, reading.stored);
  /** The account at Avenia, or a new sending, can only go on with the help center. */
  const [needsSupport, setNeedsSupport] = useState(false);

  const locked = isLocked(situation);
  const wasLocked = useRef(locked);
  useEffect(() => {
    // Given back: what is missing may be another thing now.
    if (wasLocked.current && !locked) reading.now();
    wasLocked.current = locked;
  }, [locked, reading]);

  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    const target = fieldToFocus.current;
    fieldToFocus.current = null;
    if (target === PERSON) focusPersonField(actions);
    else ((target && document.getElementById(fieldId(target))) || heading.current)?.focus();
    // Also covers the browser's back button, which does not go through `goTo`.
    reading.wait();
    void flush().then(reading.now);
  }, [step, flush, reading, actions]);

  const section = SECTION_OF[step];
  const companyBlockedBy = companyBlocker(values.company, problems.company, today);
  const activityBlockedBy = declarationsBlocker(values.declarations, problems.declarations, locale);
  const blocked =
    (step === "empresa" && companyBlockedBy && t(`company.blocked.${companyBlockedBy as "cnpj"}`)) ||
    (step === "atividade" &&
      activityBlockedBy &&
      t(`activity.blocked.${activityBlockedBy as "openingReason"}`)) ||
    (step === "socios" && draft && isMalformed(draft) && t("people.blocked")) ||
    null;

  // With the step filled in, whether it is complete is up to the API.
  const answered = section !== undefined && blocked === null && status === "saved";
  useEffect(() => {
    if (answered) reading.ifOwed();
  }, [answered, reading]);

  /** On each change in a field. */
  function touched() {
    setStoppedAt(null);
    reading.edited();
  }

  function push(to: Destination) {
    setStoppedAt(null);
    if (typeof to === "string") router.push(to);
    else to();
  }

  function stay(at: Stop | null) {
    setStoppedAt(at);
    reading.stopWaiting();
    // What was saved on the way is not going to be read by a change of step.
    if (["idle", "saved"].includes(autosave.current().status)) reading.ifOwed();
  }

  /** Leaves only once everything is saved; otherwise stays, with the reason shown. */
  async function goTo(to: Destination, byMenu = false) {
    setStoppedAt(null);
    setLeaving(true);
    reading.wait();
    const [saved, personSaved] = await Promise.all([flush(), actions.finish({ leaving: true })]);
    setLeaving(false);
    if (saved && personSaved) return push(to);
    const stop: Stop = { to, byMenu };
    const now = autosave.current();
    if (!saved && now.status !== "invalid") return stay(byMenu ? stop : null);
    // Another step keeps the fields of this one, but its warning would be late there.
    const leavesAll = leavesRegistration(to);
    const lost = unsavedFields(now.problems).filter(
      (item) => leavesAll || item.section === section,
    );
    const person = actions.current().draft;
    const keepsPerson = !personSaved && (leavesAll || step === "socios");
    if (lost.length > 0) return stay(stop);
    if (!keepsPerson) return push(to);
    // In this step, a failed request is already told in the form itself.
    stay(byMenu || step !== "socios" || (person && fieldToCorrect(person)) ? stop : null);
  }

  // What is only on its way arrives without this screen. The rest is saved
  // first, and what cannot be is told, as in "Salvar e continuar depois".
  useLeaveGuard((to) => {
    if (locked || !(autosave.unsaved || draft?.dirty || draft?.saving)) return false;
    void goTo(to, true);
    return true;
  });

  useEffect(() => {
    // The menu that was used may be far from the warning.
    if (!stoppedAt?.byMenu) return;
    warningBox.current?.scrollIntoView?.({ block: "center" });
    warningBox.current?.focus({ preventScroll: true });
  }, [stoppedAt]);

  /** Before sending: waits for all that is on its way, and tells what did not arrive. */
  async function settle(): Promise<Unsettled> {
    const { uploads } = documents.actions.current();
    const underWay = COMPANY_FILE_TYPES.filter((type) => uploads[type]?.status === "sending");
    reading.wait();
    const [saved, personSaved] = await Promise.all([
      flush(),
      actions.finish({ leaving: true }),
      ...uploadsUnderWay().values(),
    ]);
    // Of a form already closed, or of who accepts the terms.
    await writesSettled();
    reading.stopWaiting();
    reading.ifOwed();
    if (!saved || !personSaved) return "unsaved";
    const after = documents.actions.current().uploads;
    return underWay.some((type) => after[type]?.status === "error") ? "file" : null;
  }

  function correctPerson() {
    setStoppedAt(null);
    if (step === "socios") return focusPersonField(actions);
    fieldToFocus.current = PERSON;
    router.push(stepHref("socios"));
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
    hasSavedData({
      ...dossier,
      empresa: values.company,
      declaracoes: values.declarations,
      pessoas: people.people,
      documentosEmpresa: documents.documents,
    });
  const resumeAt = started && completeness.data ? firstIncompleteStep(completeness.data) : null;
  const isStart = step === "inicio";

  const unsaved = unsavedFields(problems);
  const elsewhere = unsaved.every((item) => item.section !== section) ? unsaved[0] : undefined;
  const lost = unsaved.filter(
    (item) => (stoppedAt && leavesRegistration(stoppedAt.to)) || item.section === section,
  );

  const personLost =
    stoppedAt !== null &&
    draft !== null &&
    (stoppedAt.byMenu || step !== "socios" || fieldToCorrect(draft) !== null);
  const fieldsLost = stoppedAt !== null && lost.length > 0 && status === "invalid";
  const saveFailed = stoppedAt !== null && stoppedAt.byMenu && status === "error";

  // Not older than the answers.
  const isFresh =
    !completeness.loading && status !== "saving" && !people.stale && !documents.stale;
  const fresh = isFresh ? completeness.data : null;
  function missingIn(item: RegistrationStep): string[] {
    if (item !== "socios") return missingLabels(fresh, item);
    // In the people step, what is of a person is shown beside the name; in the
    // documents step, so are the files of each one.
    if (step === "socios") return missingOfNoOne(fresh);
    return step === "documentos" ? missingOfPeople(fresh) : missingLabels(fresh, item);
  }
  // What the API still misses in the steps gone through. In this one, only when
  // nothing here is left to do.
  const missing = (["empresa", "atividade", "socios", "documentos"] as const)
    .filter((item) =>
      item === step
        ? blocked === null
        : REGISTRATION_STEPS.indexOf(item) < REGISTRATION_STEPS.indexOf(step),
    )
    .map((item) => ({ step: item, labels: missingIn(item) }))
    .filter(({ labels }) => labels.length > 0);

  if (isLocked(situation)) {
    return (
      <SituationCard
        submission={situation}
        focus
        notSaved={
          autosave.unsaved ||
          people.unsaved ||
          Object.values(documents.uploads).some(
            (upload) => upload.status === "error" && upload.problem === "failed",
          )
        }
      />
    );
  }

  const canGoOn = !isStart && step !== "revisao";
  // On a phone the form of a person takes the screen, with its own buttons.
  const formOpen = step === "socios" && draft !== null;
  const heads: Partial<Record<RegistrationStep, { title: string; subtitle: string }>> = {
    inicio: { title: t("start.title"), subtitle: t("start.subtitle") },
    empresa: { title: t("steps.empresa"), subtitle: t("company.subtitle") },
    atividade: { title: t("activity.title"), subtitle: t("activity.subtitle") },
    socios: { title: t("people.stepTitle"), subtitle: t("people.subtitle") },
    documentos: { title: t("documents.title"), subtitle: t("documents.subtitle") },
    revisao: { title: t("steps.revisao"), subtitle: t("review.subtitle") },
  };
  const back = () => void goTo(stepHref(previousStep(step)));
  const saveForLater = () => void goTo(VERIFICATION_PATH);

  const warning = stoppedAt && (fieldsLost || personLost || saveFailed) && (
    <div
      ref={warningBox}
      role="alert"
      tabIndex={-1}
      className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-3.5 py-3 text-sm font-medium text-amber-900 ring-1 ring-inset ring-amber-300 focus:outline-none dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/40"
    >
      <div className="min-w-[200px] flex-1">
        {saveFailed && (
          <p>{t(autosave.failure === "unauthorized" ? "save.expired" : "save.error")}</p>
        )}
        {fieldsLost && (
          <p>
            {t(lost.every((item) => item.incomplete) ? "leave.incomplete" : "leave.notSaved", {
              count: lost.length,
            })}
          </p>
        )}
        {personLost && <p>{t("leave.person")}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {fieldsLost || personLost ? (
          <Button onClick={() => (personLost ? correctPerson() : correct(lost[0]!))}>
            {t("leave.fix")}
          </Button>
        ) : (
          <Button onClick={() => void goTo(stoppedAt.to, true)}>{t("retry")}</Button>
        )}
        <Button variant="secondary" onClick={() => push(stoppedAt.to)}>
          {t("leave.anyway")}
        </Button>
      </div>
    </div>
  );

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
      {isReturned(situation) && <SituationBanner submission={situation} />}
      {isStart && (
        <RegistrationStart
          resume={resumeAt && { done: done.size, total: FILLED_STEPS_TOTAL }}
          busy={leaving}
          onResume={() => resumeAt && goTo(stepHref(resumeAt))}
        />
      )}
      {step === "empresa" && (
        <CompanyStep
          form={sectionForm(autosave, "company", touched)}
          suggestion={dossier.sugestao}
          today={today}
        />
      )}
      {step === "atividade" && <ActivityStep form={sectionForm(autosave, "declarations", touched)} />}
      {step === "socios" && (
        <PeopleStep
          people={people}
          completeness={fresh}
          today={today}
          onEdit={() => setStoppedAt(null)}
        />
      )}
      {step === "documentos" && (
        <DocumentsStep
          documents={documents}
          conditions={{
            virtual: values.company.addressIsVirtual === true,
            indirect: people.people.some(({ fields }) => fields.ownershipIsIndirect === true),
            thirdParties: values.declarations.actsForThirdParties === true,
          }}
          people={people.people}
          completeness={completeness.data}
          fresh={isFresh}
          today={today}
          busy={leaving}
          onGoToPeople={() => void goTo(stepHref("socios"))}
        />
      )}

      {/* The review has its own list, with the way to each item. */}
      {step !== "revisao" && missing.length > 0 && (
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

      {step === "revisao" ? (
        <ReviewStep
          data={{
            company: values.company,
            declarations: values.declarations,
            people: people.people,
            documents: documents.documents,
          }}
          today={today}
          completeness={completeness}
          fresh={fresh}
          submission={submission}
          situation={situation}
          invalid={status === "invalid"}
          needsSupport={needsSupport}
          busy={leaving}
          warning={warning}
          settle={settle}
          onNeedsSupport={() => setNeedsSupport(true)}
          onBusy={setLeaving}
          onGoTo={(target) => void goTo(stepHref(target))}
          onFix={draft ? correctPerson : unsaved[0] && (() => correct(unsaved[0]!))}
          onBack={back}
          onSaveForLater={saveForLater}
        />
      ) : (
        <>
          {warning}
          <StepBar
            isStart={isStart}
            busy={leaving}
            backOnPhone={!formOpen}
            blocked={blocked}
            onBack={back}
            onSaveForLater={saveForLater}
          >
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
            {canGoOn && (
              <Button
                size="lg"
                className={cn("order-1 px-5 text-[15px] md:order-none", formOpen && "max-md:hidden")}
                disabled={leaving || blocked !== null}
                aria-describedby={blocked ? BLOCKED_ID : undefined}
                onClick={goOn}
              >
                {t("actions.continue")}
              </Button>
            )}
          </StepBar>
        </>
      )}
    </RegistrationFrame>
  );
}
