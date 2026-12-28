"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RadioBoxes } from "@/components/ui/choice-group";
import type { CompanyDocuments } from "@/lib/onboarding/company-documents";
import {
  ageOf,
  cardsFor,
  dateKeyOf,
  dateOf,
  isReady,
  OWNERSHIP_PATH_KEYS,
  OWNERSHIP_PATHS,
  readyPath,
  statusOf,
  verdictOf,
  type CardConditions,
  type CardKey,
  type DocumentStatus,
  type Verdict,
} from "@/lib/onboarding/company-files";
import type { Completeness, Person } from "@/lib/onboarding/dossier";
import { dateRule } from "@/lib/onboarding/fields";
import type { CompanyFileType } from "@/lib/onboarding/files";
import { missingPersonDocuments } from "@/lib/onboarding/requirements";
import { cn } from "@/lib/utils";
import { FileSlot, type FileStatus } from "./file-slot";
import { Notice } from "./person-form";
import { fieldId, TextField } from "./registration-fields";

interface StepData {
  documents: CompanyDocuments;
  verdict: Verdict;
  today: string;
}

/** "Documentos da empresa": one card for each document. Nothing here holds the step. */
export function DocumentsStep({
  documents,
  conditions,
  people,
  completeness,
  fresh,
  today,
  busy,
  onGoToPeople,
}: {
  documents: CompanyDocuments;
  conditions: CardConditions;
  people: Person[];
  /** The last reading, even while a newer one is on its way. */
  completeness: Completeness | null;
  /** Whether it is newer than everything stored. */
  fresh: boolean;
  today: string;
  busy: boolean;
  onGoToPeople: () => void;
}) {
  const t = useTranslations("companyRegistration");
  const verdict = verdictOf(completeness, fresh);
  const data: StepData = { documents, verdict, today };

  const cards = cardsFor(conditions).map((card) => {
    const stored = card.type && documents.documents.find((item) => item.type === card.type);
    // The chart alone answers for the chain of owners.
    const covered = card.key === "acts" && !stored && fresh && verdict.missing?.has(card.missing) === false;
    const ready = card.type
      ? covered || (stored && isReady(statusOf(card.type, stored, card.missing, verdict, today)))
      : readyPath(documents.documents, verdict, today) !== null;
    return { card, covered, ready: Boolean(ready) };
  });
  const counted = cards.filter(({ card }) => card.missing !== null);
  const current = fresh ? completeness : null;
  const old = current?.avisos.filter((n) => n.chave === "documento_antigo" && !n.pessoaId) ?? [];
  const personal = missingPersonDocuments(current).flatMap(({ id, labels }) => {
    const person = people.find((item) => item.id === id);
    return person ? [{ id, name: person.fields.fullName ?? t("people.noName"), labels }] : [];
  });

  return (
    <div className="flex flex-col gap-3">
      {verdict.missing && (
        <p className="text-sm font-semibold text-muted-foreground">
          {t("documents.count", {
            ready: counted.filter((item) => item.ready).length,
            total: counted.length,
          })}
        </p>
      )}
      {old.map(({ mensagem }) => (
        <Notice key={mensagem}>{mensagem}</Notice>
      ))}
      <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-[18px]">
        {cards.map(({ card, covered, ready }) => (
          <DocumentCard
            key={card.key}
            name={card.key}
            use={[
              t(`documents.uses.${card.use}`),
              "because" in card && t(`documents.because.${card.because}`),
            ]
              .filter(Boolean)
              .join(" · ")}
            ready={ready}
          >
            {card.missing === null && (
              <p className="text-[13px] text-muted-foreground">{t("documents.optional")}</p>
            )}
            {covered && (
              <p className="text-[13px] text-muted-foreground">{t("documents.covered")}</p>
            )}
            {card.type ? (
              <DocumentFile
                {...data}
                type={card.type}
                label={t(`documents.names.${card.key}`)}
                item={card.missing}
                plain
              />
            ) : (
              <OwnershipFiles {...data} item={card.missing} />
            )}
          </DocumentCard>
        ))}
      </div>
      {personal.length > 0 && (
        <Card className="flex flex-col items-start gap-3 p-4 md:px-[22px] md:py-5">
          <h2 className="text-[14.5px] font-bold text-foreground">{t("documents.ofPeople")}</h2>
          <ul className="list-disc pl-5 text-sm text-muted-foreground">
            {personal.map(({ id, name, labels }) => (
              <li key={id} className="break-words">
                {`${name}: ${labels.join(", ")}`}
              </li>
            ))}
          </ul>
          <Button variant="secondary" disabled={busy} onClick={onGoToPeople}>
            {t("documents.goToPeople")}
          </Button>
        </Card>
      )}
    </div>
  );
}

function DocumentCard({
  name,
  use,
  ready,
  children,
}: {
  name: CardKey;
  use: string;
  ready: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("companyRegistration.documents");
  const title = t(`names.${name}`);
  return (
    <article aria-label={title}>
      <Card className={cn("flex flex-col gap-3 p-4 md:px-[22px] md:py-5", ready && "ring-1 ring-[#bce3d0]")}>
        <div>
          <h2 className="text-[15px] font-bold text-foreground">{title}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{use}</p>
        </div>
        {children}
      </Card>
    </article>
  );
}

/** What to say of a file the API has. */
function useStatusText() {
  const t = useTranslations("companyRegistration.documents.status");
  return (status: DocumentStatus): FileStatus => {
    switch (status.status) {
      case "expiring":
        return { text: t("expiring", { days: status.days }), tone: "soon" };
      case "old":
        return { text: t("old"), tone: "soon" };
      case "ready":
        return { text: t("ready"), tone: "done" };
      default:
        return { text: t(status.status), tone: "open" };
    }
  };
}

/** The date a file asks for, if any, and the file. */
function DocumentFile({
  documents: { documents, uploads, dates, actions },
  verdict,
  today,
  type,
  label,
  item,
  plain,
  partial = false,
}: StepData & {
  type: CompanyFileType;
  label: string;
  item: string | null;
  plain?: boolean;
  /** One of the files that only count together: alone, it is never ready. */
  partial?: boolean;
}) {
  const t = useTranslations("companyRegistration");
  const statusText = useStatusText();
  const [demanded, setDemanded] = useState(false);

  const stored = documents.find((document) => document.type === type);
  const status: DocumentStatus | undefined =
    stored &&
    (partial && ageOf(type, stored, today).status !== "expired"
      ? { status: "sent" }
      : statusOf(type, stored, item, verdict, today));
  const dateKey = dateKeyOf(type);
  const date = dates[type] ?? { value: null, text: null };
  const field = `date-${type}`;
  const changed = stored && !uploads[type] && dateOf(type, stored) !== date.value;

  /** The file goes with its date, so the date comes first. */
  function hasDate() {
    if (!dateKey || date.value !== null) return true;
    setDemanded(true);
    document.getElementById(fieldId(field))?.focus();
    return false;
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {dateKey && (
        <TextField<Record<string, string | null>>
          form={{
            values: { [field]: date.value },
            problems: date.text === null ? {} : { [field]: { reason: "format", text: date.text } },
            edit: (changes) => actions.setDate(type, { value: changes[field] ?? null, text: null }),
            hold: (_field, text) => actions.setDate(type, { value: null, text }),
          }}
          field={field}
          rule={dateRule(today)}
          label={t(`documents.${dateKey}`)}
          badge={t("fields.required")}
          hint={
            changed
              ? t("people.proofDateChanged")
              : dateKey === "referenceDate"
                ? t("documents.referenceHint")
                : undefined
          }
          emptyError={t(`documents.${dateKey}Required`)}
          demanded={demanded}
          placeholder={t("company.datePlaceholder")}
          inputMode="numeric"
          mono
          className="sm:max-w-[60%]"
        />
      )}
      <FileSlot
        type={type}
        label={label}
        ready={stored !== undefined}
        status={status && statusText(status)}
        state={uploads[type]}
        plain={plain}
        replaceable
        onPick={hasDate}
        onFile={(file) => actions.upload(type, file)}
        onRetry={() => actions.retry(type)}
      />
    </div>
  );
}

/** Who owns the company, proved in one of three ways. */
function OwnershipFiles({ item, ...data }: StepData & { item: string }) {
  const t = useTranslations("companyRegistration.documents");
  const { documents, verdict, today } = data;
  const { path, actions } = documents;
  const types = OWNERSHIP_PATHS[path];
  const partial = types.length > 1;
  const ready = readyPath(documents.documents, verdict, today);
  const sending = types.some((type) => documents.uploads[type]);
  const statuses = types.map((type) => {
    const stored = documents.documents.find((document) => document.type === type);
    return stored && statusOf(type, stored, item, verdict, today).status;
  });

  return (
    <>
      <RadioBoxes
        id={fieldId("ownership")}
        label={t("oneIsEnough")}
        options={OWNERSHIP_PATH_KEYS.map((key) => ({ value: key, label: t(`paths.${key}`) }))}
        value={path}
        onChoose={actions.choosePath}
      />
      {types.map((type) => (
        <DocumentFile
          key={type}
          {...data}
          type={type}
          label={t(`files.${type}`)}
          item={item}
          partial={partial}
        />
      ))}
      {partial && statuses.includes(undefined) && (
        <p className="text-[13px] text-muted-foreground">{t("needsBoth")}</p>
      )}
      {partial && statuses.every((status) => status === "notCounted") && (
        <p className="text-[13px] text-muted-foreground">{t("status.notCounted")}</p>
      )}
      <p
        role="status"
        className="flex items-start gap-1.5 text-sm font-semibold text-[#0b6b4f] empty:hidden dark:text-primary"
      >
        {ready && (ready !== path || (partial && !sending)) && (
          <>
            <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {ready === path ? t("bothReady") : t("readyWith", { path: t(`paths.${ready}`) })}
          </>
        )}
      </p>
    </>
  );
}
