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
import { BRAZILIAN_STATES, LEGAL_NATURES } from "@/lib/onboarding/choices";
import type { CompanyFields } from "@/lib/onboarding/dossier";
import {
  cnpjRule,
  countRule,
  dateRule,
  emailRule,
  naicsRule,
  postalCodeRule,
  textRule,
} from "@/lib/onboarding/fields";
import {
  countryOf,
  DEFAULT_COUNTRY,
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
} from "@/lib/onboarding/requirements";
import { CountrySearch, fieldId, TextField, useRefusal, type SectionForm } from "./registration-fields";

type Form = SectionForm<CompanyFields>;

const STATE_OPTIONS = BRAZILIAN_STATES.map((value) => ({ value, label: value }));

/** "Empresa": who the company is, where it is and what it does. */
export function CompanyStep({ form, today }: { form: Form; today: string }) {
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:gap-[18px]">
      <CompanyData form={form} today={today} />
      <Card className="flex flex-col gap-4 p-4 md:px-[22px] md:py-5">
        <MainActivity form={form} />
        <Description form={form} />
      </Card>
    </div>
  );
}

function CompanyData({ form, today }: { form: Form; today: string }) {
  const t = useTranslations("companyRegistration");
  const refusal = useRefusal();
  const { values, problems, edit } = form;
  const country = countryOf(values);
  const inBrazil = country === DEFAULT_COUNTRY;

  /** Brazil is only shown until some of the address is filled in. */
  function editAddress(changes: Partial<CompanyFields>) {
    const filling = Object.values(changes).some((value) => value !== null);
    edit(
      filling && values.addressCountry === null
        ? { ...changes, addressCountry: DEFAULT_COUNTRY }
        : changes,
    );
  }

  function chooseCountry(code: string) {
    const changes: Partial<CompanyFields> = { addressCountry: code };
    const postalCode = problems.addressPostalCode;
    // What was not a postal code in one country may be in another.
    if (postalCode?.reason === "format") {
      const parsed = postalCodeRule(code).parse(postalCode.text);
      if (parsed.ok) changes.addressPostalCode = parsed.value;
    }
    edit(changes);
  }

  const stateError = refusal(problems.addressState);
  const natureError = refusal(problems.naturezaJuridica);

  return (
    <Card className="flex flex-col gap-3.5 p-4 md:px-[22px] md:py-5">
      <h2 className="text-[17px] font-bold text-foreground">{t("company.data")}</h2>

      <div className="grid gap-3.5 sm:grid-cols-3">
        <TextField
          form={form}
          field="cnpj"
          rule={cnpjRule}
          label={t("company.cnpj")}
          mono
          className="sm:col-span-2"
        />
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
      <TextField form={form} field="razaoSocial" rule={textRule(300)} label={t("company.legalName")} />

      <h3 className="mt-1 text-[14.5px] font-bold text-foreground">{t("company.address")}</h3>
      <TextField
        form={form}
        field="addressStreet"
        rule={textRule(200)}
        label={t("company.street")}
        onSave={(value) => editAddress({ addressStreet: value })}
      />
      <div className="grid gap-3.5 sm:grid-cols-3">
        <TextField
          form={form}
          field="addressCity"
          rule={textRule(120)}
          label={t("company.city")}
          onSave={(value) => editAddress({ addressCity: value })}
        />
        {inBrazil ? (
          <Field id={fieldId("addressState")} label={t("company.state")} error={stateError}>
            <Select
              {...fieldAria(fieldId("addressState"), { error: stateError })}
              options={STATE_OPTIONS}
              placeholder={t("fields.choose")}
              value={values.addressState ?? ""}
              onValueChange={(value) => editAddress({ addressState: value || null })}
            />
          </Field>
        ) : (
          <TextField
            form={form}
            field="addressState"
            rule={textRule(120)}
            label={t("company.state")}
            onSave={(value) => editAddress({ addressState: value })}
          />
        )}
        <TextField
          form={form}
          field="addressPostalCode"
          rule={postalCodeRule(country)}
          label={inBrazil ? t("company.cep") : t("company.postalCode")}
          inputMode={inBrazil ? "numeric" : undefined}
          mono
          onSave={(value) => editAddress({ addressPostalCode: value })}
        />
        <CountrySearch
          id={fieldId("addressCountry")}
          label={t("company.country")}
          error={refusal(problems.addressCountry)}
          value={country}
          onSelect={chooseCountry}
        />
      </div>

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
