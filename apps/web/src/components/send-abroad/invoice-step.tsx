"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FileCheck2, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { uploadInvoice } from "@/lib/send-abroad/api";
import { failureReason, type FailureReason } from "@/lib/send-abroad/errors";
import { StepActions } from "./parts";

export interface Invoice {
  documentId: string;
  name: string;
  size: number;
}

function sizeLabel(bytes: number): string {
  const [value, unit] = bytes < 1024 * 1024 ? [bytes / 1024, "KB"] : [bytes / 1024 / 1024, "MB"];
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: unit === "KB" ? 0 : 1 })} ${unit}`;
}

/**
 * The API waits for Avenia before it answers. When Avenia does not confirm the
 * file in time there is no route to ask again, so the file has to be sent again.
 */
export function InvoiceStep({
  value,
  onChange,
  onBack,
  onNext,
}: {
  value: Invoice | null;
  onChange: (value: Invoice | null) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const t = useTranslations("sendAbroad");
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [failure, setFailure] = useState<FailureReason | null>(null);

  useEffect(() => () => upload.current?.abort(), []);

  async function send(file: File | undefined) {
    if (!file || sending) return;
    onChange(null);
    if (file.type !== "application/pdf") {
      setFailure("fileNotPdf");
      return;
    }
    const controller = new AbortController();
    upload.current = controller;
    setSending(file.name);
    setFailure(null);
    try {
      const { documentId, ready } = await uploadInvoice(file, controller.signal);
      if (controller.signal.aborted) return;
      if (documentId && ready === true) {
        onChange({ documentId, name: file.name, size: file.size });
      } else {
        setFailure("documentNotReady");
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setFailure(failureReason(error));
    }
    setSending(null);
  }

  function cancel() {
    upload.current?.abort();
    setSending(null);
  }

  const pick = () => input.current?.click();
  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold text-foreground">{t("invoice.title")}</h2>
          <Badge className="font-semibold">{t("required")}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">{t("invoice.hint")}</p>
      </div>

      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        aria-label={t("invoice.title")}
        className="hidden"
        onChange={(event) => {
          void send(event.target.files?.[0]);
          // Lets the same file be chosen again.
          event.target.value = "";
        }}
      />

      {sending ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-4 text-sm"
        >
          <Spinner size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-foreground">{sending}</p>
            <p className="text-muted-foreground">{t("invoice.sending")}</p>
          </div>
          <Button type="button" variant="ghost" onClick={cancel}>
            {t("invoice.cancel")}
          </Button>
        </div>
      ) : value ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-4 text-sm">
          <FileCheck2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-foreground">{value.name}</p>
            <p className="text-muted-foreground">
              {t("invoice.ready")} · {sizeLabel(value.size)}
            </p>
          </div>
          <Button type="button" variant="secondary" onClick={pick}>
            {t("invoice.change")}
          </Button>
        </div>
      ) : (
        <div
          className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void send(event.dataTransfer.files[0]);
          }}
        >
          <FileText className="h-7 w-7" aria-hidden="true" />
          <span className="hidden sm:inline">{t("invoice.drop")}</span>
          <Button type="button" variant="secondary" onClick={pick}>
            {t("invoice.pick")}
          </Button>
          <span className="text-[13px]">{t("invoice.only")}</span>
        </div>
      )}
      {failure && (
        <div role="alert" className="space-y-1 text-sm">
          <p className="font-semibold text-destructive">{t("invoice.failed")}</p>
          <p className="text-foreground">{t(`errors.${failure}`)}</p>
        </div>
      )}

      <StepActions onBack={onBack} hint={value ? null : t("invoice.wait")}>
        <Button type="button" disabled={!value} onClick={onNext}>
          {t("continue")}
        </Button>
      </StepActions>
    </div>
  );
}
