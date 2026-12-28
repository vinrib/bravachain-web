"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Field, controlClass, controlErrorClass, fieldAria } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SearchCombobox } from "@/components/ui/search-combobox";
import { Textarea } from "@/components/ui/textarea";
import { countryName, countryOptions } from "@/lib/countries";
import type { FieldProblem, FieldProblems } from "@/lib/onboarding/autosave";
import { maskText, type FieldRule } from "@/lib/onboarding/fields";
import { cn } from "@/lib/utils";

/** One section of the registration, as the fields of a step see it. */
export interface SectionForm<F> {
  values: F;
  problems: FieldProblems<F>;
  edit: (changes: Partial<F>) => void;
  hold: (field: keyof F, text: string) => void;
}

/** Fields of `F` that hold a `V`. */
type KeyOf<F, V> = { [K in keyof F]: F[K] extends V | null ? K : never }[keyof F] & string;

/** Id of the control of a field, to take the person to it. */
export const fieldId = (field: string) => `cadastro-${field}`;

/** The fields that cannot be repeated, each with its message. */
const CONFLICTS: Partial<Record<string, "conflictCnpj" | "conflictCpf">> = {
  cnpj: "conflictCnpj",
  cpf: "conflictCpf",
};

/** Message for a field the API did not take. */
export function useRefusal() {
  const t = useTranslations("companyRegistration.errors");
  return (problem: FieldProblem | undefined, field = ""): string | null => {
    if (!problem || problem.reason === "format") return null;
    // A 409 in any other field is not about a repeated document.
    return t((problem.reason === "conflict" && CONFLICTS[field]) || "refused");
  };
}

const countClass = (enough: boolean) => cn(enough && "text-[#0b6b4f] dark:text-primary");

/**
 * Text typed by the person, stored as its rule says. What is not a value yet is
 * held instead of sent, and its error waits until the field is left.
 */
export function TextField<F, V extends string | number = string>({
  form,
  field,
  rule,
  label,
  strong,
  badge,
  hint,
  emptyError,
  demanded = false,
  minimum,
  rows,
  prefix,
  placeholder,
  inputMode,
  mono = false,
  onSave,
  className,
}: {
  form: SectionForm<F>;
  field: KeyOf<F, V>;
  rule: FieldRule<V>;
  label: string;
  strong?: boolean;
  badge?: string;
  hint?: string;
  /** Shown once the field is left empty. */
  emptyError?: string;
  /** Shows `emptyError` without waiting: something was tried that needs the field. */
  demanded?: boolean;
  /** Shows the count of characters against this minimum. */
  minimum?: number;
  /** Several lines. */
  rows?: number;
  prefix?: string;
  placeholder?: string;
  inputMode?: "numeric" | "decimal" | "email" | "url" | "tel";
  mono?: boolean;
  /** To store more than the field itself. */
  onSave?: (value: V | null) => void;
  className?: string;
}) {
  const t = useTranslations("companyRegistration");
  const refusal = useRefusal();
  const [editing, setEditing] = useState(false);
  const [left, setLeft] = useState(false);
  /** The text behind the last value, as it may have spaces that are not stored. */
  const [typed, setTyped] = useState<{ text: string; value: V | null } | null>(null);

  const id = fieldId(field);
  const value = form.values[field] as V | null;
  const problem = form.problems[field];
  let text = value === null ? "" : rule.format(value);
  if (typed && typed.value === value) text = typed.text;
  if (problem?.reason === "format") text = problem.text;

  const parsed = rule.parse(text);
  const empty = parsed.ok && parsed.value === null;
  let error = refusal(problem, field);
  if (!editing && !error) {
    if (!parsed.ok) error = t(`errors.${parsed.error.key}`, { max: parsed.error.max ?? "" });
    else if (left && empty) error = emptyError ?? null;
  }
  if (demanded && empty) error ??= emptyError ?? null;

  function change(control: HTMLInputElement | HTMLTextAreaElement, pasted: boolean) {
    const next = maskText(rule, control.value, control.selectionStart ?? control.value.length, pasted);
    if (rule.mask) {
      // Written here so that React finds it done and does not send the caret to the end.
      control.value = next.text;
      control.setSelectionRange(next.caret, next.caret);
    }
    setEditing(true);
    const result = rule.parse(next.text);
    if (!result.ok) return form.hold(field, next.text);
    setTyped({ text: next.text, value: result.value });
    if (onSave) onSave(result.value);
    else form.edit({ [field]: result.value } as unknown as Partial<F>);
  }

  const length = text.trim().length;
  const aside = minimum !== undefined && (
    <span className={countClass(length >= minimum)}>
      {t("fields.count", { count: length, min: minimum })}
    </span>
  );
  const shared = {
    ...fieldAria(id, { error, hint, aside }),
    value: text,
    placeholder,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      change(
        event.currentTarget,
        (event.nativeEvent as InputEvent).inputType === "insertFromPaste",
      ),
    onBlur: () => {
      setEditing(false);
      setLeft(true);
    },
  };

  return (
    <Field
      id={id}
      label={label}
      strong={strong}
      badge={badge}
      hint={hint}
      error={error}
      aside={aside}
      className={className}
    >
      {rows ? (
        <Textarea rows={rows} {...shared} />
      ) : (
        <Input
          {...shared}
          type="text"
          autoComplete="off"
          inputMode={inputMode}
          autoCapitalize={inputMode === "email" || inputMode === "url" ? "none" : undefined}
          prefix={
            prefix && (
              // One pixel smaller all around, not to cover the ring.
              <span className="ml-px flex h-[46px] items-center rounded-l-[11px] bg-muted px-3 text-sm font-semibold">
                {prefix}
              </span>
            )
          }
          className={cn(
            controlClass,
            "border-0 px-3.5 focus-within:ring-2 focus-within:ring-ring",
            prefix && "overflow-hidden pl-0",
            mono && "font-mono",
            error && controlErrorClass,
          )}
        />
      )}
    </Field>
  );
}

/** Search of any country, for one choice or for several. */
export function CountrySearch({
  id,
  label,
  labelNote,
  strong,
  error,
  value,
  exclude = [],
  placeholder,
  onSelect,
  onClear,
  children,
}: {
  id: string;
  label: string;
  labelNote?: string;
  strong?: boolean;
  error?: string | null;
  /** Chosen code; empty when the choices are shown apart. */
  value: string;
  /** Codes already chosen, which are not offered again. */
  exclude?: readonly string[];
  placeholder?: string;
  onSelect: (code: string) => void;
  onClear?: () => void;
  /** Between the label and the search. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("companyRegistration.fields");
  const locale = useLocale();
  const taken = new Set(exclude.map((code) => code.toUpperCase()));
  return (
    <Field id={id} label={label} labelNote={labelNote} strong={strong} error={error}>
      {children}
      <SearchCombobox
        {...fieldAria(id, { error })}
        options={countryOptions(locale).filter((option) => !taken.has(option.value))}
        value={value.toUpperCase()}
        shownValue={value && countryName(value, locale)}
        onSelect={onSelect}
        onClear={onClear}
        placeholder={placeholder}
        labels={{ empty: t("noResults"), results: (count) => t("results", { count }) }}
      />
    </Field>
  );
}
