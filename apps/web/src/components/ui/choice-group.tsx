import { Check } from "lucide-react";
import { FieldError } from "@/components/ui/field";
import type { SelectOption } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const focusRing =
  "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring";

/** Several choices, as pills over native checkboxes. */
export function CheckboxPills({
  id,
  label,
  note,
  options,
  chosen,
  tagged,
  error,
  onToggle,
}: {
  id: string;
  label: string;
  note?: string;
  options: readonly SelectOption[];
  chosen: readonly string[];
  /** Puts a tag in one of the chosen ones. */
  tagged?: { value: string; tag: string };
  error?: string | null;
  onToggle: (value: string) => void;
}) {
  const labelId = `${id}-label`;
  return (
    <div
      role="group"
      id={id}
      tabIndex={-1}
      aria-labelledby={labelId}
      aria-describedby={error ? `${id}-error` : undefined}
      className="flex min-w-0 flex-col gap-2 focus:outline-none"
    >
      <p id={labelId} className="text-[13.5px] font-bold text-foreground">
        {label}
        {note && <span className="font-normal text-muted-foreground"> · {note}</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map(({ value, label: name }) => {
          const on = chosen.includes(value);
          return (
            <label
              key={value}
              className={cn(
                "inline-flex min-h-[44px] max-w-full cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium text-foreground ring-1 ring-inset transition-colors md:min-h-[40px]",
                focusRing,
                on
                  ? "bg-primary/10 ring-[#0b6b4f] dark:ring-primary"
                  : "bg-card ring-muted-foreground/35 hover:bg-muted",
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                onChange={() => onToggle(value)}
              />
              {on && <Check className="h-3.5 w-3.5 shrink-0 text-[#0b6b4f] dark:text-primary" aria-hidden="true" />}
              <span className="min-w-0 break-words">{name}</span>
              {tagged?.value === value && (
                <span className="rounded-full bg-[#0b6b4f] px-2 py-0.5 text-xs font-bold text-white dark:bg-primary dark:text-primary-foreground">
                  {tagged.tag}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {error && <FieldError id={id}>{error}</FieldError>}
    </div>
  );
}

/** A question with two answers over native radios. Nothing is chosen for the person. */
export function YesNoQuestion({
  id,
  question,
  value,
  labels,
  extra,
  error,
  stacked = false,
  onAnswer,
  className,
}: {
  id: string;
  question: string;
  value: boolean | null;
  labels: { yes: string; no: string };
  /** Below the question. */
  extra?: React.ReactNode;
  error?: string | null;
  /** On small screens, puts the answers below the question, side to side. */
  stacked?: boolean;
  onAnswer: (answer: boolean) => void;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      id={id}
      tabIndex={-1}
      aria-labelledby={`${id}-label`}
      aria-describedby={error ? `${id}-error` : undefined}
      className={cn("flex flex-wrap items-center gap-x-4 gap-y-2.5 focus:outline-none", className)}
    >
      <div
        className={cn(
          "flex min-w-[110px] flex-1 flex-col items-start gap-1.5",
          stacked && "basis-full sm:basis-0",
        )}
      >
        <p id={`${id}-label`} className="text-[14.5px] leading-snug text-foreground">
          {question}
        </p>
        {extra}
        {error && <FieldError id={id}>{error}</FieldError>}
      </div>
      <div className={cn("flex shrink-0 gap-1.5", stacked && "w-full sm:w-auto")}>
        {([true, false] as const).map((answer) => (
          <label
            key={String(answer)}
            className={cn(
              "flex min-h-[44px] w-[82px] cursor-pointer items-center justify-center rounded-xl text-sm font-bold ring-1 ring-inset transition-colors",
              stacked && "flex-1 sm:flex-none",
              focusRing,
              value === answer
                ? "bg-[#011a0f] text-white ring-[#011a0f] dark:bg-primary dark:text-primary-foreground dark:ring-primary"
                : "bg-card text-foreground ring-muted-foreground/35 hover:bg-muted",
            )}
          >
            <input
              type="radio"
              name={id}
              className="sr-only"
              checked={value === answer}
              onChange={() => onAnswer(answer)}
            />
            {answer ? labels.yes : labels.no}
          </label>
        ))}
      </div>
    </div>
  );
}
