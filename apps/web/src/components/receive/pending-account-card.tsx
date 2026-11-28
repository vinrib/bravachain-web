"use client";

import { useTranslations } from "next-intl";
import { Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { CurrencyFlag } from "@/components/ui/flags";

/** A currency whose dedicated account is still being set up (no values/copy). */
export function PendingAccountCard({ currency }: { currency: string }) {
  const t = useTranslations("receiveAccount");
  const hasFlag = currency === "USD" || currency === "EUR" || currency === "BRL";
  const title =
    currency === "USD"
      ? t("currencyTitleUSD")
      : currency === "EUR"
        ? t("currencyTitleEUR")
        : t("currencyTitleOther", { currency });

  return (
    <Card data-testid="pending-account-card">
      <CardContent className="pt-6">
        <div className="flex items-start gap-3">
          {hasFlag ? (
            // Flag with a small "em ativação" clock badge in the corner.
            <div className="relative shrink-0">
              <CurrencyFlag currency={currency} size={36} />
              <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-warning ring-2 ring-card">
                <Clock className="h-2.5 w-2.5 text-card" />
              </span>
            </div>
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-warning/10">
              <Clock className="h-4 w-4 text-warning" />
            </div>
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-foreground">
                {title}
              </h2>
              <span className="inline-flex items-center rounded-full bg-warning/10 px-2 py-0.5 font-mono text-[11px] font-medium text-warning ring-1 ring-inset ring-warning/25">
                {t("pendingBadge")}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {t("pendingDescription", { currency })}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
