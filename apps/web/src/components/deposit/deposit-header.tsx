"use client";

import Link from "next/link";
import { formatMoney } from "@bravachain/shared";
import { useBalance } from "@/lib/hooks";
import { Skeleton } from "@/components/ui/skeleton";
import { DEPOSIT_COPY } from "@/lib/deposit/copy";

/**
 * Page header for Depósito: title, subtitle with link to the existing
 * receiving-instructions route, and the current BRL balance from GET /v1/wallet.
 * Never displays a fake 0,00 while loading (skeleton) or on failure ("—").
 */
export function DepositHeader() {
  const balance = useBalance();

  const formattedBalance =
    !balance.loading && !balance.error && balance.data !== null
      ? formatMoney(balance.data.available, {
          currency: balance.data.currency || "BRL",
        })
      : null;

  return (
    <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="font-serif text-[30px] font-bold leading-tight text-foreground">
          {DEPOSIT_COPY.title}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          {DEPOSIT_COPY.subtitlePrefix}
          <Link
            href="/instrucoes-de-recebimento"
            className="rounded-sm font-semibold text-[#0b6b4f] underline underline-offset-2 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary"
          >
            {DEPOSIT_COPY.subtitleLink}
          </Link>
          {DEPOSIT_COPY.subtitleSuffix}
        </p>
      </div>

      <div className="shrink-0 md:text-right">
        <p className="text-xs font-medium text-muted-foreground">
          {DEPOSIT_COPY.balanceLabel}
        </p>
        {balance.loading ? (
          <Skeleton
            className="mt-1 h-9 w-40 md:ml-auto"
            aria-label="Carregando saldo atual"
          />
        ) : (
          <p
            data-testid="deposit-current-balance"
            className="mt-0.5 whitespace-nowrap font-serif text-3xl font-bold leading-tight tabular-nums text-foreground sm:text-[32px]"
          >
            {formattedBalance ?? "—"}
          </p>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">
          {DEPOSIT_COPY.balanceSubLabel}
        </p>
      </div>
    </header>
  );
}
