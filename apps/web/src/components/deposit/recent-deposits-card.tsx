"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@bravachain/shared";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { DEPOSIT_COPY } from "@/lib/deposit/copy";
import {
  formatDepositDateTime,
  getRecentDeposits,
  mapDepositHistoryStatus,
  MAX_RECENT_DEPOSITS,
  type RecentDeposit,
} from "@/lib/deposit/recent";

/**
 * Right-hand card on Depósito: shows up to 5 recent PIX deposits from the
 * existing GET /v1/statement endpoint (no internal scroll, no fake rows).
 */
export function RecentDepositsCard() {
  const [items, setItems] = useState<RecentDeposit[] | null>(null);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    // Reset to loading state when retrying.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(false);
    setItems(null);
    getRecentDeposits(MAX_RECENT_DEPOSITS)
      .then((rows) => {
        if (active) setItems(rows);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [nonce]);

  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <h2 className="min-w-0 truncate font-serif text-base font-bold text-foreground">
          {DEPOSIT_COPY.recentTitle}
        </h2>
        <Link
          href="/extrato"
          className="shrink-0 whitespace-nowrap rounded-sm text-xs font-semibold text-[#0b6b4f] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary"
        >
          {DEPOSIT_COPY.recentViewStatement}
        </Link>
      </div>

      {items === null && !error ? (
        <div className="divide-y divide-border" aria-busy="true" aria-label="Carregando depósitos recentes">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="flex items-center justify-between gap-3 px-5 py-3.5">
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-32" />
              </div>
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="px-5 py-8 text-center">
          <p className="text-sm text-muted-foreground">{DEPOSIT_COPY.recentLoadError}</p>
          <button
            type="button"
            onClick={() => setNonce((n) => n + 1)}
            className="mt-3 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {DEPOSIT_COPY.recentRetry}
          </button>
        </div>
      ) : items && items.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <p className="text-sm text-muted-foreground">{DEPOSIT_COPY.recentEmpty}</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {items!.map((item) => {
            const statusView = mapDepositHistoryStatus(item.status, {
              expired: item.expired,
              expiresAt: item.expiresAt,
            });
            return (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="whitespace-nowrap text-sm font-bold tabular-nums text-foreground">
                    {formatMoney(item.amountBrl, { currency: "BRL" })}
                  </p>
                  <p className="mt-0.5 whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                    {formatDepositDateTime(item.createdAt)}
                  </p>
                </div>
                <div className="shrink-0">
                  <StatusBadge label={statusView.label} tone={statusView.tone} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
