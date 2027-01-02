"use client";

import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, FileText, RefreshCw, SlidersHorizontal } from "lucide-react";
import { formatMoney } from "@bravachain/shared";
import { cn } from "@/lib/utils";
import { isOnHold, statementStatusView } from "@/lib/statement/status";
import { categoryDirection, categoryLabel } from "@/lib/statement/category";
import { StatusBadge } from "@/components/ui/status-badge";
import { useLocale } from "@/components/i18n-provider";
import {
  BRASILIA_TIME_ZONE,
  formatForeign,
  formatRowDate,
  initials,
  isSwiftPayout,
  isWireIn,
  rowTitle,
  wireInTitle,
} from "@/lib/statement/display";
import type { StatementRow } from "@/lib/statement/types";
import { featureFlags } from "@/lib/feature-flags";
import { WireInRow } from "./wire-in-row";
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
  const wireIn = isWireIn(row);
  const { title, sub } = wireIn
    ? wireInTitle(row, locale)
    : neutralRow
      ? { title: catLabel ?? "Lançamento", sub: row.counterparty }
      : rowTitle(row, locale);
  const swift = isSwiftPayout(row);
  // The receipt of a payment from abroad shows Brasília time, and so does its row.
  const { date, time } = formatRowDate(row.createdAt, wireIn ? BRASILIA_TIME_ZONE : undefined);
  // Incoming amounts are an estimate until the status is final (FX not settled).
  const onHold = isOnHold(row.status);
  const isEstimate = direction === "in" && !status.final && !onHold;
  const signedAmount = onHold
    ? "—"
    : `${isEstimate ? "≈ " : ""}${
        // REVERSAL/ADJUSTMENT are neutral — no entrada/saída sign.
        direction === "in" ? "+ " : direction === "out" ? "− " : ""
      }${formatMoney(Math.abs(row.amountBrl))}`;
  const amountColor =
    direction === "neutral" || onHold
      ? "text-muted-foreground"
      : direction === "in"
        ? "text-[#0b6b4f] dark:text-[#7be0b0]"
        : "text-foreground";
  const badge = <StatusBadge label={status.label} tone={status.tone} solid />;

  // Withdrawals only; a SWIFT payout has its own page.
  const shortcutClass =
    "absolute bottom-3 right-4 flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground sm:bottom-auto sm:right-5 sm:top-1/2 sm:-translate-y-1/2";
  const shortcut =
    swift && featureFlags.enviarExterior && row.linkedWithdrawalId ? (
      <Link
        href={`/enviar-exterior/${encodeURIComponent(row.linkedWithdrawalId)}`}
        aria-label={OPEN_SEND[locale]}
        className={shortcutClass}
      >
        <ArrowUpRight className="h-4 w-4" />
      </Link>
    ) : direction === "out" && !swift && onViewReceipts ? (
      <button
        type="button"
        onClick={onViewReceipts}
        aria-label="Ver comprovante"
        className={shortcutClass}
      >
        <FileText className="h-4 w-4" />
      </button>
    ) : null;

  const columns = (
    <div className="hidden grid-cols-[1.6fr_0.9fr_1fr_1.1fr_1fr_auto] items-center gap-3 px-4 py-3.5 sm:grid sm:px-5">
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
            <p className={cn("text-xs text-muted-foreground", !swift && !wireIn && "truncate")}>
              {sub}
            </p>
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
        <p className={cn("text-sm font-semibold tabular-nums", amountColor)}>{signedAmount}</p>
        {isEstimate && (
          <p className="text-[11px] text-muted-foreground">estimativa</p>
        )}
      </div>

      {/* Status */}
      <div className="flex justify-start">
        {badge}
      </div>

      {/* Room for the shortcut, or for the arrow that opens the row. */}
      <span className="h-8 w-8" />
    </div>
  );

  const card = (
    // The space on the right is for the arrow that opens the row.
    <div className={cn("space-y-1.5 py-3.5 pl-4 sm:hidden", row.inbound ? "pr-10" : "pr-4")}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
          {title}
        </p>
        <div className="shrink-0 whitespace-nowrap text-right">
          <p className={cn("text-sm font-semibold tabular-nums", amountColor)}>{signedAmount}</p>
          {isEstimate && <p className="text-[11px] text-muted-foreground">estimativa</p>}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {[sub, date.slice(0, 5)].filter(Boolean).join(" · ")}
        </p>
        {badge}
      </div>
      {/* The amounts of a payment from abroad are in its details. */}
      {!wireIn && (
        <p
          className={cn(
            "font-mono text-[11px] uppercase tracking-wide text-muted-foreground",
            shortcut && "flex min-h-8 items-center pr-11",
          )}
        >
          {/* No line break between the symbol and its amount. */}
          {[
            row.internalId,
            time,
            row.amountForeign !== null && formatForeign(row).replaceAll(" ", "\u00a0"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </div>
  );

  if (wireIn) {
    return (
      <WireInRow row={row}>
        {columns}
        {card}
      </WireInRow>
    );
  }
  // One shortcut for both layouts.
  return (
    <div className="relative">
      {columns}
      {card}
      {shortcut}
    </div>
  );
}
