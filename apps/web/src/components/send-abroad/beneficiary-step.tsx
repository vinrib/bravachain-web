"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useLocale } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  controlClass,
  controlErrorClass,
  controlFocusClass,
  Field,
  fieldAria,
} from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { countryOptions } from "@/lib/countries";
import { createBeneficiary } from "@/lib/send-abroad/api";
import { failureReason, type FailureReason } from "@/lib/send-abroad/errors";
import { isReferenceValid, REFERENCE_MAX } from "@/lib/send-abroad/format";
import type { BeneficiaryBody } from "@/lib/send-abroad/types";
import { cn } from "@/lib/utils";
import { Notice, StepActions } from "./parts";

/** The values that the API takes in `beneficiaryType` and `accountStandard`. */
const BENEFICIARY_TYPES = [
  { value: "company", label: "typeCompany" },
  { value: "individual", label: "typePerson" },
] as const;
const ACCOUNT_STANDARDS = [
  { value: "iban", label: "accountIban" },
  { value: "account_number", label: "accountNumber" },
] as const;

/** What is typed here; the currency comes from the first step. */
type Form = Required<Omit<BeneficiaryBody, "currency">>;

export interface Beneficiary {
  form: Form;
  reference: string;
  /** What the API registered, and the exact body it was made from. */
  registered: { id: string; body: string } | null;
}

export const emptyBeneficiary: Beneficiary = {
  form: {
    beneficiaryName: "",
    beneficiaryType: "company",
    accountStandard: "iban",
    accountValue: "",
    bic: "",
    bankName: "",
    bankCountry: "",
    street: "",
    city: "",
    state: "",
    postalCode: "",
    country: "",
  },
  reference: "",
  registered: null,
};

const compact = (text: string) => text.replace(/\s/g, "").toUpperCase();

function toBody(form: Form, currency: string): BeneficiaryBody {
  const trimmed = Object.fromEntries(
    Object.entries(form).map(([name, value]) => [name, value.trim()]),
  ) as unknown as Form;
  const { state, postalCode, ...rest } = trimmed;
  return {
    ...rest,
    currency,
    accountValue: form.accountStandard === "iban" ? compact(form.accountValue) : rest.accountValue,
    bic: compact(form.bic),
    ...(state && { state }),
    ...(postalCode && { postalCode }),
  };
}

/** Who receives. The bank data lives only in the memory of the page. */
export function BeneficiaryStep({
  currency,
  value,
  onChange,
  onBack,
  onNext,
}: {
  currency: string;
  value: Beneficiary;
  onChange: (value: Beneficiary) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const t = useTranslations("sendAbroad");
  const { locale } = useLocale();
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<FailureReason | null>(null);
  const busy = useRef(false);
  /** The same data keeps the same key, so that a lost answer registers once. */
  const lastTry = useRef<{ key: string; body: string } | null>(null);

  const { form, reference } = value;
  const referenceError = isReferenceValid(reference) ? null : t("beneficiary.referenceInvalid");

  function errorOf(name: keyof Form): string | null {
    if (!checked || name === "state" || name === "postalCode") return null;
    if (!form[name].trim()) return t("beneficiary.missing");
    if (name === "bic" && ![8, 11].includes(compact(form.bic).length)) {
      return t("beneficiary.bicInvalid");
    }
    return null;
  }

  async function submit() {
    if (busy.current) return;
    setChecked(true);
    const complete =
      Object.entries(form).every(
        ([name, text]) => name === "state" || name === "postalCode" || text.trim(),
      ) && [8, 11].includes(compact(form.bic).length);
    if (!complete || referenceError) return;

    const data = toBody(form, currency);
    const body = JSON.stringify(data);
    if (value.registered?.body === body) return onNext();
    if (lastTry.current?.body !== body) lastTry.current = { key: crypto.randomUUID(), body };

    busy.current = true;
    setSaving(true);
    setFailure(null);
    try {
      const id = await createBeneficiary(data, lastTry.current.key);
      onChange({ ...value, registered: { id, body } });
      onNext();
    } catch (error) {
      setFailure(failureReason(error));
      setSaving(false);
    } finally {
      busy.current = false;
    }
  }

  const set = (name: keyof Form) => (text: string) =>
    onChange({ ...value, form: { ...form, [name]: text } });

  const input = (
    name: keyof Form,
    label: string,
    maxLength: number,
    extra: { hint?: string; optional?: boolean; className?: string } = {},
  ) => {
    const id = `beneficiary-${name}`;
    const messages = { error: errorOf(name), hint: extra.hint };
    return (
      <Field
        id={id}
        label={label}
        labelNote={extra.optional ? t("optional") : undefined}
        className={extra.className}
        {...messages}
      >
        <input
          {...fieldAria(id, messages)}
          className={cn(
            controlClass,
            controlFocusClass,
            "h-12 w-full px-3.5",
            messages.error && controlErrorClass,
          )}
          value={form[name]}
          maxLength={maxLength}
          autoComplete="off"
          spellCheck={false}
          disabled={saving}
          onChange={(event) => set(name)(event.target.value)}
        />
      </Field>
    );
  };

  const country = (name: "bankCountry" | "country", label: string) => {
    const id = `beneficiary-${name}`;
    const messages = { error: errorOf(name) };
    return (
      <Field id={id} label={label} {...messages}>
        <Select
          {...fieldAria(id, messages)}
          options={countries}
          placeholder={t("beneficiary.selectCountry")}
          value={form[name]}
          onValueChange={set(name)}
          autoComplete="off"
          disabled={saving}
        />
      </Field>
    );
  };

  const choice = (
    name: "beneficiaryType" | "accountStandard",
    label: string,
    options: typeof BENEFICIARY_TYPES | typeof ACCOUNT_STANDARDS,
  ) => (
    <Field id={`beneficiary-${name}`} label={label}>
      <Select
        {...fieldAria(`beneficiary-${name}`, {})}
        options={options.map((option) => ({
          value: option.value,
          label: t(`beneficiary.${option.label}`),
        }))}
        value={form[name]}
        onValueChange={set(name)}
        disabled={saving}
      />
    </Field>
  );

  const referenceMessages = {
    error: referenceError,
    hint: t("beneficiary.referenceHint"),
    aside: `${reference.length}/${REFERENCE_MAX}`,
  };
  return (
    <form
      noValidate
      autoComplete="off"
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h2 className="text-base font-bold text-foreground">{t("beneficiary.title")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {input("beneficiaryName", t("beneficiary.name"), 200, { className: "sm:col-span-2" })}
        {choice("beneficiaryType", t("beneficiary.type"), BENEFICIARY_TYPES)}
        {choice("accountStandard", t("beneficiary.accountType"), ACCOUNT_STANDARDS)}
        {input(
          "accountValue",
          t(form.accountStandard === "iban" ? "beneficiary.accountIban" : "beneficiary.accountNumber"),
          64,
        )}
        {input("bic", t("beneficiary.bic"), 16, { hint: t("beneficiary.bicHint") })}
        {input("bankName", t("beneficiary.bankName"), 200)}
        {country("bankCountry", t("beneficiary.bankCountry"))}
        {country("country", t("beneficiary.country"))}
        {input("street", t("beneficiary.street"), 200)}
        {input("city", t("beneficiary.city"), 100)}
        {input("state", t("beneficiary.state"), 100, { optional: true })}
        {input("postalCode", t("beneficiary.postalCode"), 20, { optional: true })}
      </div>

      <Field
        id="send-reference"
        label={t("beneficiary.reference")}
        labelNote={t("optional")}
        strong
        {...referenceMessages}
      >
        <input
          {...fieldAria("send-reference", referenceMessages)}
          className={cn(
            controlClass,
            controlFocusClass,
            "h-12 w-full px-3.5",
            referenceError && controlErrorClass,
          )}
          value={reference}
          maxLength={REFERENCE_MAX}
          autoComplete="off"
          disabled={saving}
          onChange={(event) => onChange({ ...value, reference: event.target.value })}
        />
      </Field>

      <p className="text-[13px] text-muted-foreground">{t("beneficiary.destination")}</p>
      {failure && <Notice tone="alert">{t(`errors.${failure}`)}</Notice>}
      <StepActions onBack={saving ? undefined : onBack}>
        <Button type="submit" disabled={saving}>
          {saving && <Spinner size="sm" className="text-current" />}
          {saving ? t("beneficiary.saving") : t("continue")}
        </Button>
      </StepActions>
    </form>
  );
}
