"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RadioBoxes } from "@/components/ui/choice-group";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Completeness, Person } from "@/lib/onboarding/dossier";
import { percentRule } from "@/lib/onboarding/fields";
import { isAdministrator, isPartner, type People } from "@/lib/onboarding/people";
import { missingOfPerson } from "@/lib/onboarding/requirements";
import { cn } from "@/lib/utils";
import { Notice, PersonForm } from "./person-form";
import { fieldId } from "./registration-fields";

/** Sum of the shares, counted in hundredths so that no float shows. */
function sumOfShares(people: Person[]): string {
  const hundredths = people
    .filter(({ fields }) => isPartner(fields) && fields.ownershipPercent !== null)
    .reduce((sum, { fields }) => sum + Math.round(Number(fields.ownershipPercent) * 100), 0);
  return (hundredths / 100).toFixed(2);
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0]!, words.at(-1)!] : words;
  return letters.map((word) => [...word][0] ?? "").join("").toUpperCase();
}

/** "Sócios e administradores": who owns and who runs the company. */
export function PeopleStep({
  people,
  completeness,
  today,
  onEdit,
}: {
  people: People;
  /** Only when it is newer than everything stored. */
  completeness: Completeness | null;
  today: string;
  onEdit: () => void;
}) {
  const t = useTranslations("companyRegistration");
  const locale = useLocale();
  const { draft, adding, terms, actions } = people;
  const busy = draft !== null || adding === "waiting";
  const [removing, setRemoving] = useState<Person | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const formHeading = useRef<HTMLHeadingElement>(null);

  const openKey = draft?.key ?? null;
  const shownKey = useRef(openKey);
  useEffect(() => {
    if (shownKey.current === openKey) return;
    shownKey.current = openKey;
    (openKey === null ? addButton : formHeading).current?.focus();
  }, [openKey]);

  const nameOf = (person: Person) => person.fields.fullName ?? t("people.noName");
  const administrators = people.people.filter((person) => isAdministrator(person.fields));
  const sumIsOff = completeness?.avisos.some((notice) => notice.chave === "soma_participacoes");
  const sum = percentRule(locale).format(sumOfShares(people.people));
  /** In the words of the API. The sum and the US have their own texts here. */
  const notices = (completeness?.avisos ?? []).flatMap(({ chave, mensagem, pessoaId }) => {
    if (chave === "sem_socio_25_porcento") return [mensagem];
    if (chave !== "documento_identidade_vencendo" && chave !== "documento_antigo") return [];
    // An old document of the company is told in the documents step.
    const person = people.people.find((item) => item.id === pessoaId);
    return person ? [`${nameOf(person)}: ${mensagem}`] : [];
  });

  return (
    <div
      className={cn(
        "grid items-start gap-3 lg:gap-[18px]",
        draft && "lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]",
      )}
    >
      <div className={cn("flex min-w-0 flex-col gap-3", draft && "max-md:hidden")}>
        <Card className="flex flex-col gap-3.5 p-4 md:px-[22px] md:py-5">
          {people.people.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("people.empty")}</p>
          ) : (
            <ul aria-label={t("people.list")} className="divide-y divide-border">
              {people.people.map((person) => (
                <PersonRow
                  key={person.id}
                  person={person}
                  name={nameOf(person)}
                  missing={completeness && missingOfPerson(completeness, person.id)}
                  busy={busy}
                  onEdit={() => actions.edit(person.id)}
                  onRemove={() => setRemoving(person)}
                />
              ))}
            </ul>
          )}
          <Button
            ref={addButton}
            variant="secondary"
            className="self-start aria-disabled:cursor-default aria-disabled:opacity-50"
            // Not `disabled`: the focus comes back here when the form closes.
            aria-disabled={busy}
            onClick={() => void actions.add()}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("people.add")}
          </Button>
          <p role="status" className="text-sm text-muted-foreground empty:hidden">
            {adding === "waiting" && t("people.updatingList")}
          </p>
          {adding === "failed" && (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
              <p>{t("people.listError")}</p>
              <Button
                variant="secondary"
                onClick={() => {
                  // This button is about to leave the screen.
                  addButton.current?.focus();
                  void actions.add();
                }}
              >
                {t("retry")}
              </Button>
            </div>
          )}
        </Card>

        {sumIsOff && <Notice>{t("people.sum", { sum })}</Notice>}
        {[...new Set(notices)].map((notice) => (
          <Notice key={notice}>{notice}</Notice>
        ))}
        <Notice>
          {t("people.administratorNeeded")}
          {administrators.length > 0 &&
            ` ${t("people.administrators", {
              names: new Intl.ListFormat(locale).format(administrators.map(nameOf)),
            })}`}
        </Notice>

        {people.people.length > 0 && (
          <Card className="p-4 md:px-[22px] md:py-5">
            <RadioBoxes
              id={fieldId("terms")}
              label={t("people.terms")}
              options={people.people.map((person) => ({ value: person.id, label: nameOf(person) }))}
              value={terms.saving ?? people.people.find((person) => person.acceptsTerms)?.id ?? null}
              disabled={terms.saving !== null}
              error={terms.failed ? t("save.error") : null}
              onChoose={(id) => void actions.chooseTerms(id)}
            />
          </Card>
        )}
      </div>

      {draft && (
        <PersonForm
          key={draft.key}
          people={people}
          draft={draft}
          today={today}
          headingRef={formHeading}
          onEdit={onEdit}
        />
      )}

      {removing && (
        <RemoveDialog
          name={nameOf(removing)}
          onRemove={() => actions.remove(removing.id)}
          onClose={() => setRemoving(null)}
          onClosed={() => addButton.current?.focus()}
        />
      )}
    </div>
  );
}

function PersonRow({
  person: { fields },
  name,
  missing,
  busy,
  onEdit,
  onRemove,
}: {
  person: Person;
  name: string;
  /** What the API still misses; `null` while it is not known. */
  missing: string[] | null;
  busy: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("companyRegistration");
  const locale = useLocale();
  const partner = isPartner(fields);
  const administrator = isAdministrator(fields);
  const role = partner ? (administrator ? "both" : "partner") : administrator ? "administrator" : null;
  const title = administrator ? fields.officerTitle : null;
  const details = [
    role && t(`people.rowRoles.${role}`),
    partner && fields.ownershipPercent && `${percentRule(locale).format(fields.ownershipPercent)}%`,
    title && (t.has(`people.titles.${title as "CEO"}`) ? t(`people.titles.${title as "CEO"}`) : title),
  ].filter(Boolean);

  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0">
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e4f4ec] text-sm font-bold text-[#0b6b4f]"
      >
        {initialsOf(name)}
      </span>
      <div className="min-w-[150px] flex-1">
        <p className="break-words text-sm font-bold text-foreground">{name}</p>
        {details.length > 0 && (
          <p className="text-[13px] text-muted-foreground">{details.join(" · ")}</p>
        )}
        {missing?.length === 0 && (
          <p className="mt-1 flex items-center gap-1 text-[13px] font-semibold text-[#0b6b4f] dark:text-primary">
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t("people.complete")}
          </p>
        )}
        {missing && missing.length > 0 && (
          <p className="mt-1 break-words text-[13px] text-muted-foreground">
            {t("people.missing", { items: missing.join(", ") })}
          </p>
        )}
      </div>
      <div className="flex gap-1">
        <Button
          variant="ghost"
          size="icon"
          disabled={busy}
          aria-label={t("people.edit", { name })}
          onClick={onEdit}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          disabled={busy}
          aria-label={t("fields.remove", { name })}
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

function RemoveDialog({
  name,
  onRemove,
  onClose,
  onClosed,
}: {
  name: string;
  onRemove: () => Promise<boolean>;
  onClose: () => void;
  /** To give the focus to something that is still there. */
  onClosed: () => void;
}) {
  const t = useTranslations("companyRegistration.people");
  const [state, setState] = useState<"asking" | "removing" | "failed">("asking");

  async function remove() {
    setState("removing");
    if (await onRemove()) onClose();
    else setState("failed");
  }

  return (
    <Dialog open onOpenChange={(open) => !open && state !== "removing" && onClose()}>
      <DialogContent
        closeLabel={t("close")}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onClosed();
        }}
      >
        <DialogTitle className="break-words">{t("removeTitle", { name })}</DialogTitle>
        <DialogDescription>{t("removeNote")}</DialogDescription>
        {state === "failed" && (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {t("removeError")}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={state === "removing"} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button variant="destructive" disabled={state === "removing"} onClick={() => void remove()}>
            {t("remove")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
