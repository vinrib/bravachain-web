"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { YesNoQuestion } from "@/components/ui/choice-group";
import { Field, fieldAria } from "@/components/ui/field";
import { SearchCombobox } from "@/components/ui/search-combobox";
import { Select } from "@/components/ui/select";
import { ACTIVITIES } from "@/lib/onboarding/activities";
import { LEGAL_NATURES } from "@/lib/onboarding/choices";
import type { CompanyFields, Suggestion } from "@/lib/onboarding/dossier";
import {
  cnpjRule,
  countRule,
  dateRule,
  emailRule,
  naicsRule,
  textRule,
  type FieldRule,
} from "@/lib/onboarding/fields";
import { DESCRIPTION_MAX, DESCRIPTION_MIN } from "@/lib/onboarding/requirements";
import { AddressFields } from "./address-fields";
import { fieldId, TextField, useRefusal, type SectionForm } from "./registration-fields";

type Form = SectionForm<CompanyFields>;

/** "Empresa": who the company is, where it is and what it does. */
export function CompanyStep({
  form,
  suggestion,
  today,
}: {
  form: Form;
  suggestion: Suggestion;
  today: string;
}) {
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:gap-[18px]">
      <CompanyData form={form} suggestion={suggestion} today={today} />
      <Card className="flex flex-col gap-4 p-4 md:px-[22px] md:py-5">
        <MainActivity form={form} />
        <Description form={form} />
      </Card>
    </div>
  );
}

/** What the account has for an empty field. Only "Usar" fills it in. */
function SuggestedValue({
  form,
  field,
  rule,
  label,
  value,
}: {
  form: Form;
  field: keyof Suggestion;
  rule: FieldRule<string>;
  label: string;
  value: string | null;
}) {
  const t = useTranslations("companyRegistration.company");
  const parsed = rule.parse(value ?? "");
  const empty = !form.values[field]?.trim() && !form.problems[field];
  if (!empty || !parsed.ok || parsed.value === null) return null;
  const suggested = parsed.value;
  return (
    <p className="break-words text-[13px] text-muted-foreground">
      {t("suggestion", { value: rule.format(suggested) })}
      {" · "}
      <button
        type="button"
        aria-label={t("useSuggestionIn", { field: label })}
        onClick={() => {
          form.edit({ [field]: suggested });
          // This button is about to leave the screen.
          document.getElementById(fieldId(field))?.focus();
        }}
        className="min-h-[44px] rounded px-1 font-bold text-[#0b6b4f] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary"
      >
        {t("useSuggestion")}
      </button>
    </p>
  );
}

function CompanyData({
  form,
  suggestion,
  today,
}: {
  form: Form;
  suggestion: Suggestion;
  today: string;
}) {
  const t = useTranslations("companyRegistration");
  const refusal = useRefusal();
  const { values, problems, edit } = form;
  const natureError = refusal(problems.naturezaJuridica);

  return (
    <Card className="flex flex-col gap-3.5 p-4 md:px-[22px] md:py-5">
      <h2 className="text-[17px] font-bold text-foreground">{t("company.data")}</h2>

      <div className="grid gap-3.5 sm:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
          <TextField form={form} field="cnpj" rule={cnpjRule} label={t("company.cnpj")} mono />
          <SuggestedValue
            form={form}
            field="cnpj"
            rule={cnpjRule}
            label={t("company.cnpj")}
            value={suggestion.cnpj}
          />
        </div>
        <TextField
          form={form}
          field="dataConstituicao"
          rule={dateRule(today)}
          label={t("company.openingDate")}
          placeholder={t("company.datePlaceholder")}
          inputMode="numeric"
          mono
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <TextField form={form} field="razaoSocial" rule={textRule(300)} label={t("company.legalName")} />
        <SuggestedValue
          form={form}
          field="razaoSocial"
          rule={textRule(300)}
          label={t("company.legalName")}
          value={suggestion.razaoSocial}
        />
      </div>

      <h3 className="mt-1 text-[14.5px] font-bold text-foreground">{t("company.address")}</h3>
      <AddressFields form={form} />

      <YesNoQuestion
        id={fieldId("addressIsVirtual")}
        question={t("company.virtual")}
        value={values.addressIsVirtual}
        labels={{ yes: t("fields.yes"), no: t("fields.no") }}
        extra={<Badge className="font-semibold">{t("fields.required")}</Badge>}
        error={refusal(problems.addressIsVirtual)}
        stacked
        onAnswer={(answer) => edit({ addressIsVirtual: answer })}
        className="rounded-xl bg-background/40 px-3.5 py-3 ring-1 ring-inset ring-border"
      />

      <div className="grid gap-3.5 sm:grid-cols-3">
        <Field
          id={fieldId("naturezaJuridica")}
          label={t("company.legalNature")}
          error={natureError}
        >
          <Select
            {...fieldAria(fieldId("naturezaJuridica"), { error: natureError })}
            options={LEGAL_NATURES.map(({ value, key }) => ({
              value,
              label: t(`company.natures.${key}`),
            }))}
            placeholder={t("fields.choose")}
            value={values.naturezaJuridica ?? ""}
            onValueChange={(value) => edit({ naturezaJuridica: value || null })}
          />
        </Field>
        <TextField<CompanyFields, number>
          form={form}
          field="employeeCount"
          rule={countRule}
          label={t("company.employees")}
          inputMode="numeric"
        />
        <TextField
          form={form}
          field="website"
          rule={textRule(300)}
          label={t("company.website")}
          inputMode="url"
        />
        <TextField
          form={form}
          field="companyEmail"
          rule={emailRule}
          label={t("company.email")}
          inputMode="email"
          className="sm:col-span-2"
        />
      </div>
    </Card>
  );
}

function MainActivity({ form }: { form: Form }) {
  const t = useTranslations("companyRegistration");
  const refusal = useRefusal();
  const { values, problems, edit } = form;
  const [choosesCode, setChoosesCode] = useState(false);

  const id = fieldId("naicsCode");
  const code = values.naicsCode ?? "";
  const known = ACTIVITIES.find((activity) => activity.value === code);
  // A code typed halfway is only on the screen: it cannot be hidden by the search.
  const incomplete = problems.naicsCode?.reason === "format";
  const byCode = choosesCode || incomplete;
  const error = refusal(problems.naicsCode);
  const hint = t("company.activityHint");

  return (
    <div className="flex flex-col gap-2">
      {byCode ? (
        <TextField
          form={form}
          field="naicsCode"
          rule={naicsRule}
          label={t("company.activityCode")}
          strong
          badge={t("fields.required")}
          hint={known?.label}
          inputMode="numeric"
          mono
        />
      ) : (
        <Field
          id={id}
          label={t("company.activity")}
          strong
          badge={t("fields.required")}
          error={error}
        >
          <SearchCombobox
            {...fieldAria(id, { error })}
            options={ACTIVITIES}
            value={code}
            shownValue={known ? `${known.value} · ${known.label}` : code}
            onSelect={(value) => edit({ naicsCode: value })}
            onClear={() => edit({ naicsCode: null })}
            placeholder={t("company.activityPlaceholder")}
            labels={{
              empty: t("company.activityNotFound"),
              results: (count) => t("fields.results", { count }),
            }}
            showValues
            inline
          />
        </Field>
      )}
      <button
        type="button"
        onClick={() => {
          // Going back to the search gives up on a code typed halfway.
          if (incomplete) edit({ naicsCode: values.naicsCode });
          setChoosesCode(!byCode);
        }}
        className="min-h-[44px] self-start rounded px-0.5 text-sm font-bold text-[#0b6b4f] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary"
      >
        {byCode ? t("company.searchByName") : t("company.knowsCode")}
      </button>
      <p className="text-[13px] text-muted-foreground">{hint}</p>
    </div>
  );
}

function Description({ form }: { form: Form }) {
  const t = useTranslations("companyRegistration.company");
  return (
    <TextField
      form={form}
      field="businessDescription"
      rule={textRule(DESCRIPTION_MAX)}
      label={t("description")}
      hint={t("descriptionHint")}
      strong
      minimum={DESCRIPTION_MIN}
      rows={6}
    />
  );
}
