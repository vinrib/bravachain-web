"use client";

import { useTranslations } from "next-intl";
import { Check, Info, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FieldError } from "@/components/ui/field";
import {
  acceptedTypes,
  documentOfFile,
  maxMegabytes,
  type FileType,
} from "@/lib/onboarding/files";
import type { UploadProblem, UploadState } from "@/lib/onboarding/people";
import { cn } from "@/lib/utils";
import { fieldId } from "./registration-fields";

/** Problems that sending the same file again may solve. */
const WORTH_RETRYING: readonly UploadProblem[] = ["person", "expired", "failed"];

/** What to say of a file the API has. */
export interface FileStatus {
  text: string;
  /** `done`: ready. `soon`: ready, with something to know. `open`: not ready. */
  tone: "done" | "soon" | "open";
}

/** One file: what it is, whether the API has it, and the sending. */
export function FileSlot({
  type,
  label,
  note,
  badge,
  ready,
  status,
  state,
  plain = false,
  replaceable = false,
  onPick,
  onFile,
  onRetry,
}: {
  type: FileType;
  label: string;
  /** Before the hint with the formats. */
  note?: string;
  badge?: string;
  /** Whether the API has a file of this type. */
  ready: boolean;
  /** In place of a plain "ready". */
  status?: FileStatus;
  state: UploadState | undefined;
  /** Without the box and the visible label, for a card that already has them. */
  plain?: boolean;
  /** Takes another file while one is being sent. */
  replaceable?: boolean;
  /** Called before the files are opened; `false` keeps them closed. */
  onPick?: () => boolean;
  onFile: (file: File) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("companyRegistration.people.files");
  const id = fieldId(`file-${type}`);
  const accepted = acceptedTypes(type);
  // Which texts tell the formats.
  const format = documentOfFile(type) ? "image" : accepted.length === 1 ? "pdf" : "any";
  const sending = state?.status === "sending";
  const problem = state?.status === "error" ? state.problem : null;
  const shown: FileStatus | null =
    ready && !state ? (status ?? { text: t("ready"), tone: "done" }) : null;
  const disabled = sending && !replaceable;

  let error = problem && t(`problems.${problem}`);
  if (problem === "wrongType") error = t(`${format}Only`);
  const StatusIcon = shown?.tone === "open" ? Info : Check;

  return (
    <div
      data-slot-type={type}
      className={cn(
        "flex min-w-0 flex-col gap-2",
        !plain && "rounded-xl px-3.5 py-3 ring-1 ring-inset",
        !plain && (problem ? "ring-destructive" : "ring-border"),
        !plain && shown && shown.tone !== "open" && "bg-primary/5",
      )}
    >
      <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", plain && "sr-only")}>
        <label htmlFor={id} className="text-[13.5px] font-bold text-foreground">
          {label}
        </label>
        {badge && <Badge className="font-semibold">{badge}</Badge>}
      </div>
      <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
        {note && `${note} `}
        {t(`${format}Hint`, { max: maxMegabytes(type) })}
      </p>
      {/* Always there: a live region added together with its text is not read. */}
      <p
        id={`${id}-status`}
        role="status"
        className={cn(
          "flex items-start gap-1.5 text-sm font-semibold text-muted-foreground",
          shown?.tone === "done" && "text-[#0b6b4f] dark:text-primary",
          shown?.tone === "soon" && "text-amber-900 dark:text-amber-200",
        )}
      >
        {sending && t("sending")}
        {shown && (
          <>
            <StatusIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {shown.text}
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
            accept={accepted.join(",")}
            disabled={disabled}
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
              disabled && "pointer-events-none opacity-50",
            )}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {t(shown || (sending && replaceable) ? "replace" : "send")}
          </label>
        </div>
      </div>
    </div>
  );
}
