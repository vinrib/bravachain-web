"use client";

import { useTranslations } from "next-intl";
import { Field, fieldAria } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { BRAZILIAN_STATES } from "@/lib/onboarding/choices";
import type { CompanyFields } from "@/lib/onboarding/dossier";
import { postalCodeRule, textRule } from "@/lib/onboarding/fields";
import { countryOf, DEFAULT_COUNTRY } from "@/lib/onboarding/requirements";
import { CountrySearch, fieldId, TextField, useRefusal, type SectionForm } from "./registration-fields";

type AddressValues = Pick<
  CompanyFields,
  "addressStreet" | "addressCity" | "addressState" | "addressPostalCode" | "addressCountry"
>;

const STATE_OPTIONS = BRAZILIAN_STATES.map((value) => ({ value, label: value }));

/** Address in parts, of the company or of a person. */
export function AddressFields({ form }: { form: SectionForm<AddressValues> }) {
  const t = useTranslations("companyRegistration");
  const refusal = useRefusal();
  const { values, problems, edit } = form;
  const country = countryOf(values);
  const inBrazil = country === DEFAULT_COUNTRY;

  /** Brazil is only shown until some of the address is filled in. */
  function editAddress(changes: Partial<AddressValues>) {
    const filling = Object.values(changes).some((value) => value !== null);
    edit(
      filling && values.addressCountry === null
        ? { ...changes, addressCountry: DEFAULT_COUNTRY }
        : changes,
    );
  }

  function chooseCountry(code: string) {
    const changes: Partial<AddressValues> = { addressCountry: code };
    const postalCode = problems.addressPostalCode;
    // What was not a postal code in one country may be in another.
    if (postalCode?.reason === "format") {
      const parsed = postalCodeRule(code).parse(postalCode.text);
      if (parsed.ok) changes.addressPostalCode = parsed.value;
    }
    edit(changes);
  }

  const stateError = refusal(problems.addressState);

  return (
    <>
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
    </>
  );
}
