"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, ChevronLeft, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { CurrencyFlag } from "@/components/ui/flags";
import { AccountCard } from "@/components/receive/account-card";
import { PendingAccountCard } from "@/components/receive/pending-account-card";
import { ReceiveStepsBanner } from "@/components/receive/receive-steps-banner";
import { RailSummaryCard } from "@/components/receive/rail-summary-card";
import { getAccounts } from "@/lib/receive/api";
import { featureFlags } from "@/lib/feature-flags";
import { RECEIVE_PURPOSE_COPY } from "@/lib/receive/purpose-copy";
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
      {/* Discreet breadcrumb back to Início */}
      <div>
        <Link
          href="/"
          className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>{t("backHome")}</span>
        </Link>
      </div>

      {loading ? (
        <div className="space-y-6">
          <div>
            <h1 className="font-serif text-[28px] font-bold tracking-tight text-foreground">
              {t("title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
          </div>
          <div
            className="flex justify-center py-12"
            role="status"
            aria-label={t("loadingLabel")}
          >
            <Spinner size="lg" />
          </div>
        </div>
      ) : error ? (
        <div className="space-y-6">
          <div>
            <h1 className="font-serif text-[28px] font-bold tracking-tight text-foreground">
              {t("title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
          </div>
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
          <ReceiveStepsBanner />
        </div>
      ) : isEmpty || !activeItem ? (
        <div className="space-y-6">
          <div>
            <h1 className="font-serif text-[28px] font-bold tracking-tight text-foreground">
              {t("title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
          </div>
          <Card data-testid="receive-empty-card">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {t("emptyMessage")}
            </CardContent>
          </Card>
          <ReceiveStepsBanner />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Top currency pill switcher (scrollable on mobile; only real API currencies) */}
          <div className="flex items-center gap-3 overflow-x-auto pb-1">
            <span className="shrink-0 text-xs font-medium text-muted-foreground">
              {t("receiveIn")}
            </span>
            <div
              role="tablist"
              aria-label={t("currencyTabsLabel")}
              className="flex items-center gap-2"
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
                      "flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "bg-foreground text-card shadow-xs"
                        : "border border-border bg-card text-foreground hover:bg-muted/60",
                    )}
                  >
                    <CurrencyFlag currency={item.currency} size={20} />
                    <span>{item.currency}</span>
                    {item.isPending && (
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] font-medium",
                          isSelected
                            ? "bg-warning/25 text-card"
                            : "bg-warning/15 text-warning",
                        )}
                      >
                        {tAccount("pendingBadge")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Currency hero */}
          <div className="flex items-center gap-3.5">
            <CurrencyFlag currency={activeItem.currency} size={48} />
            <div className="min-w-0">
              <p className="font-serif text-[28px] font-bold leading-none text-foreground sm:text-[32px]">
                {activeItem.currency}
              </p>
              <h1 className="mt-1 font-sans text-sm font-normal text-muted-foreground">
                {t("title")}
              </h1>
            </div>
          </div>

          {/* Main 2-column content */}
          <div
            id={`receive-panel-${activeItem.currency}`}
            role="tabpanel"
            aria-labelledby={`receive-tab-${activeItem.currency}`}
            className="grid grid-cols-1 gap-8 lg:grid-cols-12"
          >
            {/* Primary column: AccountCard (with settlement callout) + discreet exclusive notice, or PendingAccountCard */}
            <div className="min-w-0 space-y-4 lg:col-span-7">
              {activeItem.account ? (
                <>
                  <AccountCard account={activeItem.account} />

                  <div
                    data-testid="exclusive-account-notice"
                    className="flex items-start gap-2 px-1 pt-0.5 text-xs text-muted-foreground"
                  >
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    <p className="leading-relaxed">
                      <span className="font-semibold text-foreground">
                        {t("exclusiveTitle")}.
                      </span>{" "}
                      {t("exclusiveBody")}
                    </p>
                  </div>
                </>
              ) : (
                <PendingAccountCard currency={activeItem.currency} />
              )}
            </div>

            {/* Secondary column: Informações resumidas + Disponibilidade + discreet 3 steps + /extrato link */}
            <div className="min-w-0 space-y-6 lg:col-span-5">
              <RailSummaryCard currency={activeItem.currency} />

              <ReceiveStepsBanner />

              <Link
                href="/extrato"
                data-testid="track-payments-link"
                className="group flex min-h-[44px] items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-2xs transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

              {featureFlags.finalidadeRecebimento && (
                <Link
                  href="/recebimentos/finalidade"
                  data-testid="receive-purpose-codes-link"
                  className="group flex min-h-[44px] items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-2xs transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">
                      {RECEIVE_PURPOSE_COPY.nav.shortcutTitle}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {RECEIVE_PURPOSE_COPY.nav.shortcutDesc}
                    </p>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden="true"
                  />
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
