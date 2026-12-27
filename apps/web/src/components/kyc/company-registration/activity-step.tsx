"use client";

import { useLocale, useTranslations } from "next-intl";
import { TriangleAlert, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { CheckboxPills, YesNoQuestion } from "@/components/ui/choice-group";
import { Field, fieldAria } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { countryName } from "@/lib/countries";
import {
  ACCOUNT_PURPOSES,
  FUND_SOURCES,
  REVENUE_BANDS,
  setPrincipal,
  toggleChoice,
  TX_COUNT_BANDS,
} from "@/lib/onboarding/choices";
import type { DeclarationFields } from "@/lib/onboarding/dossier";
import { amountRule, textRule } from "@/lib/onboarding/fields";
import {
  ACCOUNT_USE_MAX,
  ACCOUNT_USE_MIN,
  JUSTIFICATION_MAX,
  JUSTIFICATION_MIN,
  OPENING_REASON_MAX,
} from "@/lib/onboarding/requirements";
import { CountrySearch, fieldId, TextField, useRefusal, type SectionForm } from "./registration-fields";

type Form = SectionForm<DeclarationFields>;

/**
 * "Atividade e declarações". The answers are the person's: nothing comes chosen
 * and none of them gets a comment.
 */
export function ActivityStep({ form }: { form: Form }) {
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-[18px]">
      <AccountUse form={form} />
      <Declarations form={form} />
    </div>
  );
}

const cardClass = "flex flex-col gap-4 p-4 md:px-[22px] md:py-5";
const titleClass = "text-[17px] font-bold text-foreground";

function AccountUse({ form }: { form: Form }) {
  const t = useTranslations("companyRegistration");
  const locale = useLocale();
  const { values } = form;

  return (
    <Card className={cardClass}>
      <h2 className={titleClass}>{t("activity.use")}</h2>
      <TextField
        form={form}
        field="openingReason"
        rule={textRule(OPENING_REASON_MAX)}
        label={t("activity.reason")}
        strong
        badge={t("fields.required")}
        rows={3}
      />
      <RankedChoices form={form} field="accountPurposes" values={ACCOUNT_PURPOSES} />
      <RankedChoices form={form} field="fundSources" values={FUND_SOURCES} />

      <div className="grid items-end gap-3.5 sm:grid-cols-2">
        <BandSelect form={form} field="avgMonthlyRevenueBand" values={REVENUE_BANDS} />
        <BandSelect form={form} field="monthlyTxCountBand" values={TX_COUNT_BANDS} />
      </div>

      <div className="grid items-start gap-3.5 border-t border-dashed border-border pt-4 sm:grid-cols-2">
        <TextField
          form={form}
          field="annualRevenueUsd"
          rule={amountRule({ locale, min: 0, stored: values.annualRevenueUsd })}
          label={t("activity.annualRevenue")}
          badge={t("fields.required")}
          hint={t("activity.amountHint")}
          emptyError={t("activity.annualRevenueEmpty")}
          prefix="US$"
          placeholder="0"
          inputMode="numeric"
          mono
        />
        <TextField
          form={form}
          field="estimatedMonthlyVolumeUsd"
          rule={amountRule({ locale, min: 1, stored: values.estimatedMonthlyVolumeUsd })}
          label={t("activity.monthlyVolume")}
          badge={t("fields.required")}
          hint={t("activity.amountHint")}
          emptyError={t("activity.monthlyVolumeEmpty")}
          prefix="US$"
          placeholder="0"
          inputMode="numeric"
          mono
        />
      </div>
    </Card>
  );
}

/** Several choices, stored with the principal first. */
function RankedChoices({
  form,
  field,
  values,
}: {
  form: Form;
  field: "accountPurposes" | "fundSources";
  values: readonly string[];
}) {
  const t = useTranslations("companyRegistration.activity");
  const refusal = useRefusal();
  const chosen = form.values[field];
  const id = fieldId(field);
  const nameOf = (value: string) =>
    values.includes(value) ? t(`${field}.options.${value}` as Parameters<typeof t>[0]) : value;
  const toOption = (value: string) => ({ value, label: nameOf(value) });
  // A stored value that is not in the list is still a choice of the company.
  const unknown = chosen.filter((value) => !values.includes(value));

  return (
    <div className="flex flex-col gap-2.5">
      <CheckboxPills
        id={id}
        label={t(`${field}.label`)}
        note={t("rankedNote")}
        options={[...values, ...unknown].map(toOption)}
        chosen={chosen}
        tagged={chosen[0] ? { value: chosen[0], tag: t("principal") } : undefined}
        error={refusal(form.problems[field])}
        onToggle={(value) => form.edit({ [field]: toggleChoice(chosen, value) })}
      />
      {chosen.length > 1 && (
        <div className="flex items-center gap-2.5">
          <label
            id={`${id}-principal-label`}
            htmlFor={`${id}-principal`}
            className="text-[13.5px] font-semibold text-muted-foreground"
          >
            {t("principal")}
          </label>
          <Select
            id={`${id}-principal`}
            aria-labelledby={`${id}-principal-label ${id}-label`}
            className="flex-1"
            options={chosen.map(toOption)}
            value={chosen[0]!}
            onValueChange={(value) => form.edit({ [field]: setPrincipal(chosen, value) })}
          />
        </div>
      )}
    </div>
  );
}

function BandSelect({
  form,
  field,
  values,
}: {
  form: Form;
  field: "avgMonthlyRevenueBand" | "monthlyTxCountBand";
  values: readonly string[];
}) {
  const t = useTranslations("companyRegistration");
  const refusal = useRefusal();
  const id = fieldId(field);
  const error = refusal(form.problems[field]);
  return (
    <Field id={id} label={t(`activity.${field}.label`)} error={error}>
      <Select
        {...fieldAria(id, { error })}
        options={values.map((value) => ({
          value,
          label: t(`activity.${field}.options.${value}` as Parameters<typeof t>[0]),
        }))}
        placeholder={t("fields.choose")}
        value={form.values[field] ?? ""}
        onValueChange={(value) => form.edit({ [field]: value || null })}
      />
    </Field>
  );
}

const QUESTIONS = [
  "bearerShares",
  "actsForThirdParties",
  "belongsToFoundation",
  "isRegulated",
  "issuedToken",
] as const;

function Declarations({ form }: { form: Form }) {
  const t = useTranslations("companyRegistration");
  const refusal = useRefusal();
  const { values, problems, edit } = form;

  // The answers only show or hide the blocks: what was written in them stays.
  return (
    <Card className={cardClass}>
      <div>
        <h2 className={titleClass}>{t("activity.declarations")}</h2>
        <p className="mt-2 text-[13.5px] text-muted-foreground">{t("activity.declarationsNote")}</p>
      </div>
      <div className="divide-y divide-border border-t border-border">
        {QUESTIONS.map((question) => (
          <YesNoQuestion
            key={question}
            id={fieldId(question)}
            question={t(`activity.questions.${question}`)}
            value={values[question]}
            labels={{ yes: t("fields.yes"), no: t("fields.no") }}
            error={refusal(problems[question])}
            onAnswer={(answer) => edit({ [question]: answer })}
            className="py-2.5"
          />
        ))}
      </div>

      {values.isRegulated === false && (
        <TextField
          form={form}
          field="notRegulatedJustification"
          rule={textRule(JUSTIFICATION_MAX)}
          label={t("activity.notRegulated")}
          strong
          minimum={JUSTIFICATION_MIN}
          rows={4}
        />
      )}
      {values.isRegulated === true && (
        <div className="grid items-start gap-3.5 sm:grid-cols-2">
          <TextField
            form={form}
            field="licenseType"
            rule={textRule(200)}
            label={t("activity.licenseType")}
          />
          <CountrySearch
            id={fieldId("licenseCountry")}
            label={t("activity.licenseCountry")}
            error={refusal(problems.licenseCountry)}
            value={values.licenseCountry ?? ""}
            placeholder={t("fields.searchCountry")}
            onSelect={(code) => edit({ licenseCountry: code })}
            onClear={() => edit({ licenseCountry: null })}
          />
        </div>
      )}

      {values.actsForThirdParties === true && (
        <section className="flex flex-col gap-3 rounded-2xl bg-amber-50/60 p-4 ring-1 ring-inset ring-amber-300 dark:bg-amber-500/5 dark:ring-amber-500/40">
          <h3 className="text-[15.5px] font-bold text-foreground">{t("activity.additional")}</h3>
          <TextField
            form={form}
            field="accountUseDescription"
            rule={textRule(ACCOUNT_USE_MAX)}
            label={t("activity.accountUse")}
            strong
            minimum={ACCOUNT_USE_MIN}
            rows={5}
          />
          <p className="flex items-start gap-2.5 rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-300 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/40">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t("activity.partnersAgreement")}
          </p>
        </section>
      )}

      <ClientCountries form={form} />
    </Card>
  );
}

function ClientCountries({ form }: { form: Form }) {
  const t = useTranslations("companyRegistration");
  const locale = useLocale();
  const refusal = useRefusal();
  const chosen = form.values.mainClientCountries;
  const id = fieldId("mainClientCountries");
  const change = (mainClientCountries: string[]) => form.edit({ mainClientCountries });

  return (
    <CountrySearch
      id={id}
      label={t("activity.clientCountries")}
      labelNote={t("activity.clientCountriesNote")}
      strong
      error={refusal(form.problems.mainClientCountries)}
      value=""
      exclude={chosen}
      placeholder={t("fields.searchCountry")}
      onSelect={(code) => change([...chosen, code])}
    >
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {chosen.map((code) => {
            const name = countryName(code, locale);
            return (
              <li key={code}>
                <button
                  type="button"
                  aria-label={t("fields.remove", { name })}
                  onClick={() => {
                    change(chosen.filter((item) => item !== code));
                    // The button is gone: the search is the next thing to use.
                    document.getElementById(id)?.focus();
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary/10 px-3.5 text-sm font-medium text-foreground ring-1 ring-inset ring-[#0b6b4f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:ring-primary md:min-h-[40px]"
                >
                  {name}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </CountrySearch>
  );
}
