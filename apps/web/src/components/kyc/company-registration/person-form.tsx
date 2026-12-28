"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RadioBoxes, YesNoQuestion } from "@/components/ui/choice-group";
import { Field, fieldAria } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { OFFICER_TITLES } from "@/lib/onboarding/choices";
import type { PersonFields } from "@/lib/onboarding/dossier";
import {
  cpfRule,
  dateRule,
  emailRule,
  expiryDateRule,
  percentRule,
  phoneRule,
  textRule,
} from "@/lib/onboarding/fields";
import {
  ADDRESS_PROOF,
  filesOfDocument,
  ID_DOCUMENT_KINDS,
  POWERS_PROOF,
  type PersonFileType,
} from "@/lib/onboarding/files";
import {
  fieldToCorrect,
  isAdministrator,
  isMalformed,
  isPartner,
  PERSON_PARTS,
  type People,
  type PersonDraft,
} from "@/lib/onboarding/people";
import { cn } from "@/lib/utils";
import { AddressFields } from "./address-fields";
import { FileSlot } from "./file-slot";
import { CountrySearch, fieldId, TextField, useRefusal, type SectionForm } from "./registration-fields";

const ROLES = { partner: ["SOCIO"], administrator: ["ADMIN"], both: ["SOCIO", "ADMIN"] } as const;
type Role = keyof typeof ROLES;
const ROLE_KEYS = Object.keys(ROLES) as Role[];

const PART_NAMES = ["personal", "role", "address", "document"] as const;
const LAST_PART = PERSON_PARTS.length - 1;

/** Takes the person to the first field to correct, whichever part it is in. */
export function focusPersonField({ current, showPart }: People["actions"]) {
  const { draft } = current();
  const field = draft && fieldToCorrect(draft);
  if (!field) return;
  // The other parts are out of the screen on a phone.
  flushSync(() => showPart(PERSON_PARTS.findIndex((part) => part.includes(field))));
  document.getElementById(fieldId(field))?.focus();
}

/** One part of the form; on a phone, only the current one is shown. */
function Part({ index, current, children }: { index: number; current: number; children: React.ReactNode }) {
  const t = useTranslations("companyRegistration.people.parts");
  return (
    <section
      aria-labelledby={fieldId(`part-${index}`)}
      className={cn("flex flex-col gap-3.5", index !== current && "max-md:hidden")}
    >
      <h3
        id={fieldId(`part-${index}`)}
        tabIndex={-1}
        className="text-[14.5px] font-bold text-foreground focus:outline-none"
      >
        {t(PART_NAMES[index]!)}
      </h3>
      {children}
    </section>
  );
}

/** The person being added or edited. Mount it with the `key` of the draft. */
export function PersonForm({
  people,
  draft,
  today,
  headingRef,
  onEdit,
}: {
  people: People;
  draft: PersonDraft;
  today: string;
  headingRef: React.Ref<HTMLHeadingElement>;
  /** Called on each change. */
  onEdit: () => void;
}) {
  const t = useTranslations("companyRegistration");
  const locale = useLocale();
  const refusal = useRefusal();
  const { actions } = people;
  const { values, problems, part, proofDate } = draft;
  const [proofDemanded, setProofDemanded] = useState(false);

  const form: SectionForm<PersonFields> = {
    values,
    problems,
    edit: (changes) => {
      onEdit();
      actions.change(changes);
    },
    hold: (field, text) => {
      onEdit();
      actions.hold(field, text);
    },
  };
  const { edit } = form;

  const documents = people.people.find((person) => person.id === draft.id)?.documents ?? [];
  const partner = isPartner(values);
  const administrator = isAdministrator(values);
  const role = ROLE_KEYS.find(
    (key) => ROLES[key].length === values.roles.length && ROLES[key].every((r) => values.roles.includes(r)),
  );
  const titleError = refusal(problems.officerTitle);
  const proof = documents.find((item) => item.type === ADDRESS_PROOF);
  const malformed = isMalformed(draft);

  async function save() {
    if (!(await actions.finish())) focusPersonField(actions);
  }

  function goToPart(next: number) {
    flushSync(() => actions.showPart(next));
    document.getElementById(fieldId(`part-${next}`))?.focus();
  }

  function next() {
    if (isMalformed(draft, part)) focusPersonField(actions);
    else goToPart(part + 1);
  }

  /** The file goes with its date, so the date comes first. */
  function hasProofDate() {
    if (proofDate.value !== null) return true;
    setProofDemanded(true);
    document.getElementById(fieldId("proofIssuedAt"))?.focus();
    return false;
  }

  const slot = (type: PersonFileType) => ({
    type,
    ready: documents.some((item) => item.type === type),
    state: draft.uploads[type],
    onFile: (file: File) => void actions.upload(type, file),
    onRetry: () => void actions.retryUpload(type),
  });
  const country = (field: "nationality" | "birthCountry" | "docIssuerCountry", label: string) => (
    <CountrySearch
      id={fieldId(field)}
      label={label}
      error={refusal(problems[field])}
      value={values[field] ?? ""}
      placeholder={t("fields.searchCountry")}
      onSelect={(code) => edit({ [field]: code })}
      onClear={() => edit({ [field]: null })}
    />
  );

  return (
    <Card className="flex flex-col gap-5 p-4 md:px-[22px] md:py-5">
      <div>
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="break-words text-[17px] font-bold text-foreground focus:outline-none"
        >
          {t(draft.id === null ? "people.newPerson" : "people.editPerson")}
        </h2>
        <p className="mt-1 text-[13px] text-muted-foreground md:hidden">
          {t("people.part", { current: part + 1, total: PERSON_PARTS.length })}
        </p>
      </div>

      <Part index={0} current={part}>
        <TextField
          form={form}
          field="fullName"
          rule={textRule(200)}
          label={t("people.fullName")}
          badge={t("fields.required")}
          emptyError={t("people.nameRequired")}
          demanded={draft.nameMissing}
        />
        <div className="grid gap-3.5 sm:grid-cols-2">
          <TextField
            form={form}
            field="cpf"
            rule={cpfRule}
            label={t("people.cpf")}
            inputMode="numeric"
            mono
          />
          <TextField
            form={form}
            field="dateOfBirth"
            rule={dateRule(today)}
            label={t("people.dateOfBirth")}
            placeholder={t("company.datePlaceholder")}
            inputMode="numeric"
            mono
          />
          {country("nationality", t("people.nationality"))}
          {country("birthCountry", t("people.birthCountry"))}
        </div>
        <Notice>{t("people.usNotice")}</Notice>
      </Part>

      <Part index={1} current={part}>
        <RadioBoxes
          id={fieldId("roles")}
          label={t("people.role")}
          options={ROLE_KEYS.map((key) => ({ value: key, label: t(`people.roles.${key}`) }))}
          value={role ?? null}
          error={refusal(problems.roles)}
          onChoose={(key) => edit({ roles: [...ROLES[key]] })}
          className="sm:grid-cols-3"
        />
        {partner && (
          <>
            <TextField
              form={form}
              field="ownershipPercent"
              rule={percentRule(locale)}
              label={t("people.ownership")}
              inputMode="decimal"
              className="sm:max-w-[50%]"
            />
            <YesNoQuestion
              id={fieldId("ownershipIsIndirect")}
              question={t("people.indirect")}
              value={values.ownershipIsIndirect}
              labels={{ yes: t("fields.yes"), no: t("fields.no") }}
              error={refusal(problems.ownershipIsIndirect)}
              stacked
              onAnswer={(answer) => edit({ ownershipIsIndirect: answer })}
              className="rounded-xl bg-background/40 px-3.5 py-3 ring-1 ring-inset ring-border"
            />
          </>
        )}
        {administrator && (
          <Field id={fieldId("officerTitle")} label={t("people.title")} error={titleError}>
            <Select
              {...fieldAria(fieldId("officerTitle"), { error: titleError })}
              options={OFFICER_TITLES.map((value) => ({ value, label: t(`people.titles.${value}`) }))}
              placeholder={t("fields.choose")}
              value={values.officerTitle ?? ""}
              onValueChange={(value) => edit({ officerTitle: value || null })}
            />
          </Field>
        )}
        <div className="grid gap-3.5 sm:grid-cols-2">
          <TextField
            form={form}
            field="email"
            rule={emailRule}
            label={t("people.email")}
            inputMode="email"
          />
          <TextField
            form={form}
            field="phone"
            rule={phoneRule}
            label={t("people.phone")}
            inputMode="tel"
          />
        </div>
        {administrator && !partner && (
          <FileSlot {...slot(POWERS_PROOF)} label={t("people.powers")} note={t("people.powersNote")} />
        )}
      </Part>

      <Part index={2} current={part}>
        <AddressFields form={form} />
        <TextField<{ proofIssuedAt: string | null }>
          form={{
            values: { proofIssuedAt: proofDate.value },
            problems:
              proofDate.text === null
                ? {}
                : { proofIssuedAt: { reason: "format", text: proofDate.text } },
            edit: ({ proofIssuedAt }) =>
              actions.dateProof({ value: proofIssuedAt ?? null, text: null }),
            hold: (_field, text) => actions.dateProof({ value: null, text }),
          }}
          field="proofIssuedAt"
          rule={dateRule(today)}
          label={t("people.proofDate")}
          badge={t("fields.required")}
          hint={proof && proof.issuedAt !== proofDate.value ? t("people.proofDateChanged") : undefined}
          emptyError={t("people.proofDateRequired")}
          demanded={proofDemanded}
          placeholder={t("company.datePlaceholder")}
          inputMode="numeric"
          mono
          className="sm:max-w-[50%]"
        />
        <FileSlot {...slot(ADDRESS_PROOF)} label={t("people.proof")} onPick={hasProofDate} />
      </Part>

      <Part index={3} current={part}>
        <RadioBoxes
          id={fieldId("docType")}
          label={t("people.document")}
          options={ID_DOCUMENT_KINDS.map((kind) => ({
            value: kind,
            label: t(`people.documents.${kind}`),
            note: kind === "RNM_CRNM" ? t("people.rnmNotice") : undefined,
          }))}
          value={values.docType}
          error={refusal(problems.docType)}
          onChoose={(kind) => {
            onEdit();
            actions.chooseDocument(kind);
          }}
          className="sm:grid-cols-2"
        />
        <div className="grid gap-3.5 sm:grid-cols-2">
          <TextField
            form={form}
            field="docNumber"
            rule={textRule(64)}
            label={t("people.docNumber")}
            mono
          />
          {country("docIssuerCountry", t("people.docIssuer"))}
          <TextField
            form={form}
            field="docExpiryDate"
            rule={expiryDateRule(today)}
            label={t("people.docExpiry")}
            badge={t("fields.required")}
            emptyError={t("people.docExpiryRequired")}
            placeholder={t("company.datePlaceholder")}
            inputMode="numeric"
            mono
          />
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2">
          {/* By type, and not by side: a file belongs to one kind of document. */}
          {filesOfDocument(values.docType).map(({ type, side }) => (
            <FileSlot key={type} {...slot(type)} label={t(`people.sides.${side}`)} />
          ))}
        </div>
      </Part>

      {draft.failure && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          <p>
            {draft.failure === "unauthorized" && t("save.expired")}
            {draft.failure === "unknown" && t("save.error")}
            {draft.failure === "refused" && t("people.refused")}
          </p>
          {draft.failure === "unauthorized" && (
            <a
              href="/login"
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-[44px] items-center rounded font-semibold text-foreground underline underline-offset-4"
            >
              {t("save.signIn")}
            </a>
          )}
          {draft.failure !== "refused" && (
            <Button variant="secondary" disabled={draft.saving || malformed} onClick={() => void save()}>
              {t("retry")}
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
        {part > 0 && (
          <Button variant="ghost" className="md:hidden" onClick={() => goToPart(part - 1)}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {t("people.previousPart")}
          </Button>
        )}
        <Button variant="secondary" className="ml-auto" onClick={actions.close}>
          {t("people.cancel")}
        </Button>
        {part < LAST_PART && (
          <Button className="md:hidden" onClick={next}>
            {t("people.nextPart")}
          </Button>
        )}
        <Button
          className={cn(part < LAST_PART && "max-md:hidden")}
          disabled={malformed}
          aria-busy={draft.saving}
          onClick={() => void save()}
        >
          {t(draft.saving ? "save.saving" : "people.save")}
        </Button>
      </div>
    </Card>
  );
}

/** Something to know, which holds nothing. */
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-muted/40 px-3.5 py-3 text-[13px] text-muted-foreground ring-1 ring-inset ring-border">
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
