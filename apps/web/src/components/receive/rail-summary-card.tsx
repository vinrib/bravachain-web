"use client";

import { useTranslations } from "next-intl";
import { Clock, Landmark, ReceiptText, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { CurrencyFlag } from "@/components/ui/flags";
import { settlementFor } from "@/lib/receive/account-content";

interface RailSummaryCardProps {
  currency: string;
}

export function RailSummaryCard({ currency }: RailSummaryCardProps) {
  const t = useTranslations("receiveInstructions");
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

  return (
    <Card data-testid="rail-summary-card">
      <CardContent className="space-y-4 pt-6">
        <div className="flex items-center gap-2">
          <Landmark className="h-4 w-4 shrink-0 text-primary" />
          <h2 className="text-base font-semibold text-foreground">
            {t("railSummaryTitle")}
          </h2>
        </div>

        <dl className="divide-y divide-border text-sm">
          {/* Moeda */}
          <div className="flex items-center justify-between gap-3 py-3 first:pt-0">
            <dt className="text-xs text-muted-foreground">
              {t("railCurrencyLabel")}
            </dt>
            <dd className="flex items-center gap-2 font-medium text-foreground">
              <CurrencyFlag currency={currency} size={20} />
              <span>{currencyLabel}</span>
            </dd>
          </div>

          {/* Prazo (reutiliza settlementFor() tal como está) */}
          <div className="space-y-1.5 py-3">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>{t("railSettlementLabel")}</span>
            </dt>
            <dd className="space-y-1 text-xs leading-relaxed text-foreground">
              {settlement && settlement.lines.length > 0 ? (
                <>
                  {settlement.lines.map((line) => (
                    <p key={line.method}>
                      <span className="font-semibold">{line.method}:</span>{" "}
                      {line.time}
                    </p>
                  ))}
                  {settlement.note && (
                    <p className="pt-0.5 text-muted-foreground">
                      {settlement.note}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-muted-foreground">
                  {t("railSettlementUnavailable")}
                </p>
              )}
            </dd>
          </div>

          {/* Quem pode pagar */}
          <div className="space-y-1 py-3">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>{t("railWhoCanPayLabel")}</span>
            </dt>
            <dd className="text-xs leading-relaxed text-foreground">
              {whoCanPay}
            </dd>
          </div>

          {/* Comissão Bravachain (sem linha de tarifa com número) */}
          <div className="space-y-1 pt-3">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ReceiptText className="h-3.5 w-3.5 shrink-0" />
              <span>{t("railCommissionLabel")}</span>
            </dt>
            <dd className="text-xs font-medium text-foreground">
              {t("railCommissionValue")}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
