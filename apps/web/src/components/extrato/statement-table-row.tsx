"use client";

import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, FileText, RefreshCw, SlidersHorizontal } from "lucide-react";
import { formatMoney } from "@bravachain/shared";
import { cn } from "@/lib/utils";
import { statementStatusView } from "@/lib/statement/status";
import { categoryDirection, categoryLabel } from "@/lib/statement/category";
import { StatusBadge } from "@/components/ui/status-badge";
import { useLocale } from "@/components/i18n-provider";
import {
  formatForeign,
  formatRowDate,
  initials,
  isSwiftPayout,
  rowTitle,
} from "@/lib/statement/display";
import type { StatementRow } from "@/lib/statement/types";
import { featureFlags } from "@/lib/feature-flags";
import en from "@/locales/en.json";
import es from "@/locales/es.json";
import pt from "@/locales/pt.json";

const OPEN_SEND = {
  pt: pt.sendAbroad.openSend,
  en: en.sendAbroad.openSend,
  es: es.sendAbroad.openSend,
};

export function StatementTableRow({
  row,
  onViewReceipts,
}: {
  row: StatementRow;
  onViewReceipts?: () => void;
}) {
  const { locale } = useLocale();
  const status = statementStatusView(row.status);
  // Direction: category decides (DEPOSIT=in, WITHDRAWAL=out, REVERSAL/ADJUSTMENT
  // =neutral); falls back to the legacy type before PR #56 ships.
  const direction = categoryDirection(row.category, row.type);
  const catLabel = row.category ? categoryLabel(row.category, locale) : null;

  // REVERSAL/ADJUSTMENT have no counterparty — title is the category label.
  const neutralRow = direction === "neutral";
  const { title, sub } = neutralRow
    ? { title: catLabel ?? "Lançamento", sub: row.counterparty }
    : rowTitle(row, locale);
  const swift = isSwiftPayout(row);
  const { date, time } = formatRowDate(row.createdAt);
  // Incoming amounts are an estimate until the status is final (FX not settled).
  const isEstimate = direction === "in" && !status.final;

  return (
    <div className="grid grid-cols-[1.6fr_0.9fr_1fr_1.1fr_1fr_auto] items-center gap-3 px-4 py-3.5 sm:px-5">
      {/* Contraparte */}
      <div className="flex min-w-0 items-center gap-3">
        <span className="relative shrink-0">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
            {initials(title)}
          </span>
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full ring-2 ring-card",
              direction === "in"
                ? "bg-[#12a46b] text-white"
                : "bg-[#8a918c] text-white",
            )}
          >
            {direction === "in" ? (
              <ArrowDownLeft className="h-2.5 w-2.5" />
            ) : direction === "out" ? (
              <ArrowUpRight className="h-2.5 w-2.5" />
            ) : row.category === "ADJUSTMENT" ? (
              <SlidersHorizontal className="h-2.5 w-2.5" />
            ) : (
              <RefreshCw className="h-2.5 w-2.5" />
            )}
          </span>
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{title}</p>
          {sub && (
            <p className={cn("text-xs text-muted-foreground", !swift && "truncate")}>{sub}</p>
          )}
          {row.internalId && (
            <p className="truncate font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
              {row.internalId}
            </p>
          )}
        </div>
      </div>

      {/* Data */}
      <div className="min-w-0">
        <p className="text-sm text-foreground">{date}</p>
        <p className="font-mono text-[11px] text-muted-foreground">{time}</p>
      </div>

      {/* Moeda */}
      <p className="truncate text-right text-sm text-foreground tabular-nums sm:text-left">
        {formatForeign(row)}
      </p>

      {/* Total (R$) */}
      <div className="text-right">
        <p
          className={cn(
            "text-sm font-semibold tabular-nums",
            direction === "in"
              ? "text-[#0b6b4f] dark:text-[#7be0b0]"
              : direction === "neutral"
                ? "text-muted-foreground"
                : "text-foreground",
          )}
        >
          {isEstimate ? "≈ " : ""}
          {/* REVERSAL/ADJUSTMENT are neutral — no entrada/saída sign. */}
          {direction === "in" ? "+ " : direction === "out" ? "− " : ""}
          {formatMoney(Math.abs(row.amountBrl))}
        </p>
        {isEstimate && (
          <p className="text-[11px] text-muted-foreground">estimativa</p>
        )}
      </div>

      {/* Status */}
      <div className="flex justify-start">
        <StatusBadge label={status.label} tone={status.tone} />
      </div>

      {/* Comprovante shortcut (withdrawals only); a SWIFT payout has its own page. */}
      <div className="flex justify-end">
        {swift && featureFlags.enviarExterior && row.linkedWithdrawalId ? (
          <Link
            href={`/enviar-exterior/${encodeURIComponent(row.linkedWithdrawalId)}`}
            aria-label={OPEN_SEND[locale]}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        ) : direction === "out" && !swift && onViewReceipts ? (
          <button
            type="button"
            onClick={onViewReceipts}
            aria-label="Ver comprovante"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <FileText className="h-4 w-4" />
          </button>
        ) : (
          <span className="h-8 w-8" />
        )}
      </div>
    </div>
  );
}
