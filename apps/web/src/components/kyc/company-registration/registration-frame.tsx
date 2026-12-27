import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import type { AutosaveFailure, AutosaveStatus } from "@/lib/onboarding/autosave";
import { REGISTRATION_STEPS, type RegistrationStep } from "@/lib/onboarding/registration-steps";
import { cn } from "@/lib/utils";

const linkClass =
  "rounded font-semibold text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** What surrounds every step: title, company, saving state, steps, legal text. */
export function RegistrationFrame({
  step,
  done,
  headingRef,
  title,
  subtitle,
  companyName,
  saveStatus,
  saveFailure,
  onRetrySave,
  onGoToField,
  onRetryProgress,
  busy,
  onStep,
  children,
}: {
  step: RegistrationStep;
  /** Steps confirmed by the completeness reading; empty without a valid one. */
  done: ReadonlySet<RegistrationStep>;
  headingRef: React.Ref<HTMLHeadingElement>;
  title: string;
  subtitle?: string;
  companyName: string | null;
  saveStatus: AutosaveStatus;
  saveFailure: AutosaveFailure | null;
  onRetrySave: () => void;
  /** Given only when the field to correct is in another step. */
  onGoToField?: () => void;
  /** Given only when the progress could not be read. */
  onRetryProgress?: () => void;
  busy: boolean;
  onStep: (step: RegistrationStep) => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("companyRegistration");
  const expired = saveStatus === "error" && saveFailure === "unauthorized";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <header className="flex flex-col gap-2 md:flex-row md:items-end md:gap-4">
        <div className="min-w-0 flex-1">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-serif text-[19px] font-bold text-foreground focus:outline-none md:text-[26px]"
          >
            {title}
          </h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="min-w-0 text-[13px] text-muted-foreground md:max-w-[50%] md:text-right">
          {companyName && <p className="break-words">{companyName}</p>}
          <div className="flex flex-wrap items-center gap-x-2 md:justify-end">
            {/* Always there: a live region added together with its text is not read. */}
            <p
              aria-live="polite"
              className={cn((saveStatus === "error" || saveStatus === "invalid") && "text-destructive")}
            >
              {saveStatus !== "idle" && (
                <span>{t(expired ? "save.expired" : `save.${saveStatus}`)}</span>
              )}
            </p>
            {/* In another tab: this one has what was typed. */}
            {expired && (
              <a
                href="/login"
                target="_blank"
                rel="noopener"
                className={cn(linkClass, "inline-flex min-h-[44px] items-center")}
              >
                {t("save.signIn")}
              </a>
            )}
            {saveStatus === "error" && (
              <button type="button" onClick={onRetrySave} className={cn(linkClass, "min-h-[44px]")}>
                {t("retry")}
              </button>
            )}
            {saveStatus === "invalid" && onGoToField && (
              <button type="button" onClick={onGoToField} className={cn(linkClass, "min-h-[44px]")}>
                {t("save.goToField")}
              </button>
            )}
          </div>
        </div>
      </header>

      <RegistrationSteps step={step} done={done} busy={busy} onStep={onStep} />

      {onRetryProgress && (
        <p role="alert" className="text-sm text-muted-foreground">
          {t("progressError")}{" "}
          <button type="button" onClick={onRetryProgress} className={cn(linkClass, "min-h-[44px]")}>
            {t("retry")}
          </button>
        </p>
      )}

      {children}

      <footer className="border-t border-border pt-3">
        <p className="text-pretty text-xs text-muted-foreground">{t("legal")}</p>
      </footer>
    </div>
  );
}

function RegistrationSteps({
  step,
  done,
  busy,
  onStep,
}: {
  step: RegistrationStep;
  done: ReadonlySet<RegistrationStep>;
  busy: boolean;
  onStep: (step: RegistrationStep) => void;
}) {
  const t = useTranslations("companyRegistration.steps");
  const position = REGISTRATION_STEPS.indexOf(step);

  return (
    <>
      <div className="md:hidden">
        <div className="mb-1.5 flex justify-between text-[13px] text-muted-foreground">
          <span>{t("position", { current: position + 1, total: REGISTRATION_STEPS.length })}</span>
          <span className="font-semibold">{t(step)}</span>
        </div>
        <div aria-hidden="true" className="flex gap-1">
          {REGISTRATION_STEPS.map((item, index) => (
            <span
              key={item}
              className={cn(
                "h-1 flex-1 rounded",
                index <= position ? "bg-[#0b6b4f] dark:bg-primary" : "bg-border",
              )}
            />
          ))}
        </div>
      </div>

      <ol aria-label={t("label")} className="hidden items-center gap-2 md:flex">
        {REGISTRATION_STEPS.map((item, index) => {
          const current = item === step;
          const isDone = !current && done.has(item);
          const last = index === REGISTRATION_STEPS.length - 1;
          return (
            <li key={item} className={cn("flex min-w-0 items-center gap-2", !last && "flex-1")}>
              {isDone ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onStep(item)}
                  aria-label={t("backTo", { step: t(item) })}
                  className="flex min-h-[44px] items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-[#0b6b4f] text-white dark:bg-primary dark:text-primary-foreground">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
                  </span>
                  <span className="whitespace-nowrap text-sm text-muted-foreground underline underline-offset-4">
                    {t(item)}
                  </span>
                </button>
              ) : (
                <span
                  aria-current={current ? "step" : undefined}
                  className={cn(
                    "flex min-h-[44px] items-center gap-2 whitespace-nowrap text-sm",
                    current ? "font-bold text-foreground" : "font-medium text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[12.5px] font-bold",
                      current
                        ? "bg-[#011a0f] text-white dark:bg-primary dark:text-primary-foreground"
                        : // A ring: globals.css sets the color of every border.
                          "ring-[1.5px] ring-inset ring-muted-foreground",
                    )}
                  >
                    {index + 1}
                  </span>
                  <span>{t(item)}</span>
                </span>
              )}
              {!last && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-0.5 min-w-3 flex-1 rounded",
                    isDone ? "bg-[#0b6b4f] dark:bg-primary" : "bg-border",
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
