"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { CurrencyFlag } from "@/components/ui/flags";
import { settlementFor } from "@/lib/receive/account-content";
import { cn } from "@/lib/utils";

type SummaryTab = "settlement" | "whoCanPay" | "commission";

interface RailSummaryCardProps {
  currency: string;
}

export function RailSummaryCard({ currency }: RailSummaryCardProps) {
  const t = useTranslations("receiveInstructions");
  const [activeTab, setActiveTab] = useState<SummaryTab>("settlement");
  const settlement = settlementFor(currency);

  const currencyLabel =
    currency === "USD"
      ? t("railCurrencyUSD")
      : currency === "EUR"
        ? t("railCurrencyEUR")
        : currency;

  const whoCanPay =
    currency === "USD"
      ? t("railWhoCanPayUSD")
      : currency === "EUR"
        ? t("railWhoCanPayEUR")
        : t("railWhoCanPayOther");

  const availableRails =
    currency === "USD"
      ? [t("availabilityUsdWire"), t("availabilityUsdAch")]
      : currency === "EUR"
        ? [t("availabilityEurSepa")]
        : [];

  const tabs: Array<{ id: SummaryTab; label: string }> = [
    { id: "settlement", label: t("railTabSettlement") },
    { id: "whoCanPay", label: t("railTabWhoCanPay") },
    { id: "commission", label: t("railTabCommission") },
  ];

  const question =
    activeTab === "settlement"
      ? t("railSettlementQuestion")
      : activeTab === "whoCanPay"
        ? t("railWhoCanPayQuestion")
        : t("railCommissionQuestion");

  return (
    <div className="space-y-6" data-testid="rail-summary-card">
      {/* Informações resumidas — pill tabs + stacked white cards */}
      <section className="space-y-3">
        <h2 className="font-serif text-xl font-bold text-foreground">
          {t("railSummaryTitle")}
        </h2>

        <div
          role="tablist"
          aria-label={t("railSummaryTabsLabel")}
          className="flex flex-wrap items-center gap-2"
        >
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "min-h-[38px] rounded-full px-4 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "bg-foreground text-card shadow-xs"
                    : "border border-border bg-card text-foreground hover:bg-muted/60",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-muted-foreground">{question}</p>

        <div className="space-y-2.5" data-testid="rail-summary-panel">
          {activeTab === "settlement" && (
            <>
              {settlement && settlement.lines.length > 0 ? (
                <>
                  {settlement.lines.map((line) => (
                    <div
                      key={line.method}
                      className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-2xs"
                    >
                      <p className="text-xs text-muted-foreground">
                        {line.method}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold leading-snug text-foreground">
                        {line.time}
                      </p>
                    </div>
                  ))}
                  {settlement.note && (
                    <p className="px-1 text-xs leading-relaxed text-muted-foreground">
                      {settlement.note}
                    </p>
                  )}
                </>
              ) : (
                <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-2xs">
                  <p className="text-sm text-muted-foreground">
                    {t("railSettlementUnavailable")}
                  </p>
                </div>
              )}
            </>
          )}

          {activeTab === "whoCanPay" && (
            <>
              <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-2xs">
                <p className="text-xs text-muted-foreground">
                  {t("railCurrencyLabel")}
                </p>
                <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-foreground">
                  <CurrencyFlag currency={currency} size={18} />
                  <span>{currencyLabel}</span>
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-2xs">
                <p className="text-xs text-muted-foreground">
                  {t("railWhoCanPayLabel")}
                </p>
                <p className="mt-0.5 text-sm font-semibold leading-snug text-foreground">
                  {whoCanPay}
                </p>
              </div>
            </>
          )}

          {activeTab === "commission" && (
            <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-2xs">
              <p className="text-xs text-muted-foreground">
                {t("railCommissionLabel")}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {t("railCommissionValue")}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Disponibilidade — only real active rails (no SWIFT em breve / SEPA Instant) */}
      {availableRails.length > 0 && (
        <section className="space-y-3" data-testid="rail-availability-card">
          <h2 className="font-serif text-xl font-bold text-foreground">
            {t("availabilityTitle")}
          </h2>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card shadow-2xs">
            {availableRails.map((rail) => (
              <li
                key={rail}
                className="flex items-center gap-3 px-4 py-3.5 text-sm font-semibold text-foreground"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="h-3 w-3 stroke-[2.5]" />
                </span>
                <span>{rail}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
