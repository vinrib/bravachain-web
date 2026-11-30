"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { isPending } from "@/lib/receive/labels";
import type { ReceiveDict } from "@/lib/receive/i18n";

interface CopyFieldProps {
  label: string;
  value: unknown;
  dict: Pick<ReceiveDict, "copy" | "copied" | "pending">;
  emphasize?: boolean;
  /** Wrap onto multiple lines instead of truncating — for long free-text values (addresses). */
  wrap?: boolean;
  /** Render the value in monospace — for account numbers, routing codes, IBAN, SWIFT, and references. */
  mono?: boolean;
  /**
   * "box" (default): standalone muted pill row used in InstructionsView.
   * "row": borderless clean row inside a `divide-y` card with a discreet icon copy button.
   */
  variant?: "box" | "row";
}

/**
 * One labelled value with a copy button. Pending values ("A confirmar") are
 * shown muted and are NOT copyable.
 */
export function CopyField({
  label,
  value,
  dict,
  emphasize,
  wrap,
  mono,
  variant = "box",
}: CopyFieldProps) {
  const [copied, setCopied] = useState(false);
  const pending = isPending(value);
  const text = typeof value === "string" ? value : value == null ? "" : String(value);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked — leave the value visible for manual copy.
    }
  }

  if (variant === "row") {
    return (
      <div
        className={cn(
          "flex items-center justify-between gap-4 px-5 py-4",
          emphasize && "bg-primary/[0.04]",
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{label}</p>
          {pending ? (
            <p className="mt-0.5 text-sm font-medium text-warning">
              {dict.pending}
            </p>
          ) : (
            <p
              className={cn(
                "mt-0.5 text-[15px] font-semibold text-foreground tabular-nums",
                mono && "font-mono tracking-tight",
                wrap ? "whitespace-normal break-words" : "truncate",
              )}
            >
              {text || "—"}
            </p>
          )}
        </div>
        {!pending && text && (
          <button
            type="button"
            onClick={copy}
            aria-label={copied ? dict.copied : dict.copy}
            title={copied ? dict.copied : dict.copy}
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              copied ? "text-success" : "text-muted-foreground hover:text-primary",
            )}
          >
            {copied ? (
              <Check className="h-4 w-4" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg px-3 py-2.5",
        emphasize ? "bg-primary/5 ring-1 ring-primary/20" : "bg-muted/50",
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{label}</p>
        {pending ? (
          <p className="text-sm font-medium text-warning">
            {dict.pending}
          </p>
        ) : (
          <p
            className={cn(
              "text-sm font-medium text-foreground tabular-nums",
              mono && "font-mono",
              wrap ? "whitespace-normal break-words" : "truncate",
            )}
          >
            {text || "—"}
          </p>
        )}
      </div>
      {!pending && text && (
        <button
          type="button"
          onClick={copy}
          aria-label={dict.copy}
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors hover:bg-primary/10",
            copied ? "text-success" : "text-primary",
          )}
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5" />
              {dict.copied}
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              {dict.copy}
            </>
          )}
        </button>
      )}
    </div>
  );
}
