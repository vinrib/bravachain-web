"use client";

import { useTranslations } from "next-intl";
import { Check, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FieldError } from "@/components/ui/field";
import {
  acceptedTypes,
  documentOfFile,
  PERSON_FILE_MAX_MB,
  type PersonFileType,
} from "@/lib/onboarding/files";
import type { UploadProblem, UploadState } from "@/lib/onboarding/people";
import { cn } from "@/lib/utils";
import { fieldId } from "./registration-fields";

/** Problems that sending the same file again may solve. */
const WORTH_RETRYING: readonly UploadProblem[] = ["person", "expired", "failed"];

/** One file of a person: what it is, whether the API has it, and the sending. */
export function FileSlot({
  type,
  label,
  note,
  badge,
  ready,
  state,
  onPick,
  onFile,
  onRetry,
}: {
  type: PersonFileType;
  label: string;
  /** Before the hint with the formats. */
  note?: string;
  badge?: string;
  /** Whether the API has a file of this type. */
  ready: boolean;
  state: UploadState | undefined;
  /** Called before the files are opened; `false` keeps them closed. */
  onPick?: () => boolean;
  onFile: (file: File) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("companyRegistration.people.files");
  const id = fieldId(`file-${type}`);
  const isImage = documentOfFile(type) !== null;
  const sending = state?.status === "sending";
  const problem = state?.status === "error" ? state.problem : null;
  const shownReady = ready && !state;

  let error = problem && t(`problems.${problem}`);
  if (problem === "wrongType") error = t(isImage ? "imageOnly" : "anyOnly");

  return (
    <div
      data-slot-type={type}
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-xl px-3.5 py-3 ring-1 ring-inset",
        problem ? "ring-destructive" : "ring-border",
        shownReady && "bg-primary/5",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <label htmlFor={id} className="text-[13.5px] font-bold text-foreground">
          {label}
        </label>
        {badge && <Badge className="font-semibold">{badge}</Badge>}
      </div>
      <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
        {note && `${note} `}
        {t(isImage ? "imageHint" : "anyHint", { max: PERSON_FILE_MAX_MB })}
      </p>
      {/* Always there: a live region added together with its text is not read. */}
      <p
        id={`${id}-status`}
        role="status"
        className={cn(
          "flex items-center gap-1.5 text-sm font-semibold",
          sending ? "text-muted-foreground" : "text-[#0b6b4f] dark:text-primary",
        )}
      >
        {sending && t("sending")}
        {shownReady && (
          <>
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("ready")}
          </>
        )}
      </p>
      {error && <FieldError id={id}>{error}</FieldError>}
      {problem && ready && <p className="text-[13px] text-muted-foreground">{t("kept")}</p>}
      <div className="flex flex-wrap gap-2">
        {problem && WORTH_RETRYING.includes(problem) && (
          <button
            type="button"
            onClick={onRetry}
            aria-label={t("retryOf", { file: label })}
            className="min-h-[44px] rounded-xl px-3.5 text-sm font-semibold text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("retry")}
          </button>
        )}
        <div className="has-[:focus-visible]:rounded-xl has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring">
          <input
            id={id}
            type="file"
            className="sr-only"
            accept={acceptedTypes(type).join(",")}
            disabled={sending}
            aria-invalid={problem ? true : undefined}
            aria-describedby={cn(`${id}-hint ${id}-status`, problem && `${id}-error`)}
            onClick={(event) => {
              if (onPick && !onPick()) event.preventDefault();
            }}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file && (!onPick || onPick())) onFile(file);
              // So that the same file can be chosen again.
              event.target.value = "";
            }}
          />
          <label
            htmlFor={id}
            className={cn(
              "inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-card px-3.5 text-sm font-semibold text-foreground ring-1 ring-inset ring-muted-foreground/35 hover:bg-muted",
              sending && "pointer-events-none opacity-50",
            )}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {t(shownReady ? "replace" : "send")}
          </label>
        </div>
      </div>
    </div>
  );
}
