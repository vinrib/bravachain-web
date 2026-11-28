"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { CurrencyFlag } from "@/components/ui/flags";
import { AccountCard } from "@/components/receive/account-card";
import { PendingAccountCard } from "@/components/receive/pending-account-card";
import { ReceiveStepsBanner } from "@/components/receive/receive-steps-banner";
import { RailSummaryCard } from "@/components/receive/rail-summary-card";
import { getAccounts } from "@/lib/receive/api";
import type { AccountsResponse, DedicatedAccount } from "@/lib/receive/types";
import { cn } from "@/lib/utils";

interface CurrencyTabItem {
  currency: string;
  account?: DedicatedAccount;
  isPending: boolean;
}

export default function InstrucoesPage() {
  const t = useTranslations("receiveInstructions");
  const tAccount = useTranslations("receiveAccount");
  const [data, setData] = useState<AccountsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(false);
    getAccounts()
      .then((d) => {
        if (active) setData(d);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [nonce]);

  const currencyTabs = useMemo<CurrencyTabItem[]>(() => {
    const accounts = data?.accounts ?? [];
    const pending = data?.pendingCurrencies ?? [];
    const seen = new Set<string>();
    const items: CurrencyTabItem[] = [];

    for (const account of accounts) {
      if (seen.has(account.currency)) continue;
      seen.add(account.currency);
      items.push({ currency: account.currency, account, isPending: false });
    }
    for (const currency of pending) {
      if (seen.has(currency)) continue;
      seen.add(currency);
      items.push({ currency, isPending: true });
    }
    return items;
  }, [data]);

  const activeItem =
    currencyTabs.find((item) => item.currency === selectedCurrency) ??
    currencyTabs[0] ??
    null;

  const isEmpty = currencyTabs.length === 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="font-serif text-[30px] font-bold tracking-tight text-foreground">
          {t("title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <ReceiveStepsBanner />

      {loading ? (
        <div
          className="flex justify-center py-12"
          role="status"
          aria-label={t("loadingLabel")}
        >
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <Card data-testid="receive-error-card">
          <CardContent className="py-8 text-center">
            <p className="text-sm text-muted-foreground">{t("errorMessage")}</p>
            <Button
              type="button"
              variant="secondary"
              className="mt-4"
              onClick={() => setNonce((n) => n + 1)}
            >
              {t("retry")}
            </Button>
          </CardContent>
        </Card>
      ) : isEmpty || !activeItem ? (
        <Card data-testid="receive-empty-card">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {t("emptyMessage")}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {/* Currency selector (only real currencies from accounts / pendingCurrencies) */}
          <div
            role="tablist"
            aria-label={t("currencyTabsLabel")}
            className="flex items-center gap-6 overflow-x-auto border-b border-border"
          >
            {currencyTabs.map((item) => {
              const isSelected = item.currency === activeItem.currency;
              return (
                <button
                  key={item.currency}
                  id={`receive-tab-${item.currency}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`receive-panel-${item.currency}`}
                  onClick={() => setSelectedCurrency(item.currency)}
                  className={cn(
                    "relative flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap pb-3 pt-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "font-semibold text-foreground"
                      : "font-medium text-muted-foreground hover:text-foreground",
                  )}
                >
                  <CurrencyFlag currency={item.currency} size={20} />
                  <span className="font-mono">{item.currency}</span>
                  {item.isPending ? (
                    <span className="inline-flex items-center rounded-full bg-warning/15 px-2 py-0.5 font-mono text-[11px] font-medium text-warning">
                      {tAccount("pendingBadge")}
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-success"
                    />
                  )}
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-foreground"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div
            id={`receive-panel-${activeItem.currency}`}
            role="tabpanel"
            aria-labelledby={`receive-tab-${activeItem.currency}`}
            className="grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            {/* Primary column: Exclusive notice + AccountCard or PendingAccountCard */}
            <div className="min-w-0 space-y-4 lg:col-span-8">
              {activeItem.account ? (
                <>
                  <div
                    data-testid="exclusive-account-notice"
                    className="flex items-start gap-2.5 rounded-xl border border-success/25 bg-success/5 px-3.5 py-3"
                  >
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold text-foreground">
                        {t("exclusiveTitle")}
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {t("exclusiveBody")}
                      </p>
                    </div>
                  </div>
                  <AccountCard
                    account={activeItem.account}
                    showSettlement={false}
                  />
                </>
              ) : (
                <PendingAccountCard currency={activeItem.currency} />
              )}
            </div>

            {/* Secondary column: Rail summary + Track payments link (stacks below card on mobile) */}
            <div className="min-w-0 space-y-4 lg:col-span-4">
              <RailSummaryCard currency={activeItem.currency} />

              <Link
                href="/extrato"
                data-testid="track-payments-link"
                className="group flex min-h-[44px] items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">
                    {t("trackPayments")}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t("trackPaymentsDesc")}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
