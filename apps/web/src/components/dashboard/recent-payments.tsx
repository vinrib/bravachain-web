"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Receipt } from "lucide-react";
import { formatMoney } from "@bravachain/shared";
import { cn } from "@/lib/utils";
import { useLocale } from "@/components/i18n-provider";
import { Card } from "@/components/ui/card";
import { TransactionRowSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { StatusBadge } from "@/components/ui/status-badge";
import { getStatement } from "@/lib/statement/api";
import { isOnHold, statementStatusView, type StatusTone } from "@/lib/statement/status";
import { formatForeign, initials, rowTitle, formatRowDate } from "@/lib/statement/display";
import type { StatementRow } from "@/lib/statement/types";

/** Text color for the mobile status line (colored text, not a pill). */
function toneTextClass(tone: StatusTone): string {
  switch (tone) {
    case "success":
      return "text-[#0b6b4f] dark:text-[#7be0b0]";
    case "error":
      return "text-[#b03030] dark:text-[#e07a7a]";
    case "neutral":
      return "text-muted-foreground";
    default:
      // processing / review both read "Em processamento" → amber.
      return "text-[#8a5310] dark:text-[#d79a3a]";
  }
}

/** "Pagamentos recentes" on Início — latest rows from /v1/statement (real data). */
export function RecentPayments() {
  const { locale } = useLocale();
  const [rows, setRows] = useState<StatementRow[] | null>(null);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(false);
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 90);
    getStatement({
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
      type: "ALL",
      page: 1,
      limit: 5,
    })
      .then((r) => {
        if (active) setRows(r.transactions);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [nonce]);

  return (
    <div>
      {/* Mobile heading (Web 14 — "Transações recentes" + pill "Ver todas"). */}
      <div className="mb-2 flex items-center justify-between px-1 md:hidden">
        <h2 className="text-base font-semibold text-foreground">Transações recentes</h2>
        <Link
          href="/extrato"
          className="rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
        >
          Ver todas
        </Link>
      </div>

      {/* Desktop heading — unchanged. */}
      <div className="mb-2 hidden items-center justify-between px-1 md:flex">
        <h2 className="text-base font-semibold text-foreground">Pagamentos recentes</h2>
        <Link href="/extrato" className="text-sm font-medium text-primary hover:underline">
          Ver extrato
        </Link>
      </div>

      <Card className="divide-y divide-border overflow-hidden">
        {rows === null && !error ? (
          <>
            <TransactionRowSkeleton />
            <TransactionRowSkeleton />
            <TransactionRowSkeleton />
          </>
        ) : error ? (
          <div className="p-4">
            <ErrorState message="Não foi possível carregar." onRetry={() => setNonce((n) => n + 1)} />
          </div>
        ) : rows && rows.length === 0 ? (
          <EmptyState
            title="Nenhuma movimentação ainda"
            description="Os créditos das suas exportações aparecerão aqui."
            icon={Receipt}
          />
        ) : (
          rows!.map((row) => {
            const inbound = row.type === "INBOUND";
            const status = statementStatusView(row.status);
            const { title } = rowTitle(row, locale);
            const { date } = formatRowDate(row.createdAt);
            // Mobile status line (mockup): inbound funds that settled read
            // "Disponível · <data>" in green; everything else uses the real
            // status label, colored by tone. Never a promised timeframe.
            const baseLabel =
              status.final && status.tone === "success" && inbound ? "Disponível" : status.label;
            const mobileStatus = status.final ? `${baseLabel} · ${date}` : baseLabel;
            return (
              <div key={row.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    inbound ? "bg-[#12a46b]/10 text-[#0b6b4f]" : "bg-muted text-muted-foreground",
                  )}
                >
                  {inbound ? initials(title) : <ArrowUpRight className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{title}</p>
                  {/* Mobile: colored status text under the name (mockup). */}
                  <p className={cn("truncate text-xs md:hidden", toneTextClass(status.tone))}>
                    {mobileStatus}
                  </p>
                  {/* Desktop: foreign/date sub-line — unchanged. */}
                  <p className="hidden truncate text-xs text-muted-foreground md:block">
                    {[inbound ? formatForeign(row) : null, date].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className={cn(
                      "whitespace-nowrap text-sm font-semibold tabular-nums",
                      // Mobile (mockup): plain dark value, no +/− sign. Desktop:
                      // keep the signed, green/dark convention (see the span).
                      "text-foreground",
                      inbound ? "md:text-[#0b6b4f] md:dark:text-[#7be0b0]" : "md:text-foreground",
                    )}
                  >
                    {isOnHold(row.status) ? (
                      "—"
                    ) : (
                      <>
                        <span className="hidden md:inline">{inbound ? "+ " : "− "}</span>
                        {formatMoney(Math.abs(row.amountBrl))}
                      </>
                    )}
                  </p>
                  {/* Desktop: status pill under the value — unchanged. */}
                  <div className="mt-0.5 hidden justify-end md:flex">
                    <StatusBadge label={status.label} tone={status.tone} />
                  </div>
                </div>
                {/* Desktop-only trailing arrow (mockup has none on mobile). */}
                <span className="hidden shrink-0 text-muted-foreground md:inline">
                  {inbound ? <ArrowDownLeft className="h-4 w-4 text-[#12a46b]" /> : null}
                </span>
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}
