"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, Copy, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CurrencyFlag } from "@/components/ui/flags";
import { CopyField } from "./copy-field";
import {
  accountFields,
  copyAllText,
  settlementFor,
  WRAPPING_FIELD_KEYS,
} from "@/lib/receive/account-content";
import type { DedicatedAccount } from "@/lib/receive/types";

function dateLocaleFor(locale: string): string {
  if (locale === "en") return "en-US";
  if (locale === "es") return "es-ES";
  return "pt-BR";
}

interface AccountCardProps {
  account: DedicatedAccount;
  /**
   * Renders the settlement block inside the card. Defaults to true for
   * standalone callers; the redesigned instructions page renders settlement
   * in the companion RailSummaryCard instead.
   */
  showSettlement?: boolean;
}

export function AccountCard({ account, showSettlement = true }: AccountCardProps) {
  const [copied, setCopied] = useState(false);
  const t = useTranslations("receiveAccount");
  const locale = useLocale();
  const fields = accountFields(account, {
    accountType: t("accountType"),
    bankAddress: t("bankAddress"),
    paymentRail: t("paymentRail"),
    beneficiaryAddress: t("beneficiaryAddress"),
    accountTypeChecking: t("accountTypeChecking"),
    accountTypeSavings: t("accountTypeSavings"),
  });
  const settlement = showSettlement ? settlementFor(account.currency) : null;

  const title =
    account.currency === "USD"
      ? t("currencyTitleUSD")
      : account.currency === "EUR"
        ? t("currencyTitleEUR")
        : t("currencyTitleOther", { currency: account.currency });

  const fieldDict = {
    copy: t("copy"),
    copied: t("copied"),
    pending: t("pending"),
  };

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(copyAllText(fields));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* leave fields visible for manual copy */
    }
  }

  return (
    <Card data-testid="account-card">
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <CurrencyFlag currency={account.currency} size={32} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-foreground">
                  {title}
                </h2>
                <span className="inline-flex items-center rounded-full bg-success/10 px-2 py-0.5 font-mono text-[11px] font-medium text-success ring-1 ring-inset ring-success/25">
                  {t("activeBadge")}
                </span>
              </div>
              {account.confirmedAt && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t("confirmedAt", {
                    date: new Date(account.confirmedAt).toLocaleDateString(
                      dateLocaleFor(locale),
                    ),
                  })}
                </p>
              )}
            </div>
          </div>
          {fields.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={copyAll}
              className="w-full gap-1.5 sm:w-auto sm:shrink-0"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-success" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? t("copiedAll") : t("copyAll")}
            </Button>
          )}
        </div>

        <div className="space-y-2" data-testid="account-fields-list">
          {fields.map((f) => (
            <CopyField
              key={f.key}
              label={f.label}
              value={f.value}
              dict={fieldDict}
              emphasize={f.key === "reference"}
              wrap={(WRAPPING_FIELD_KEYS as readonly string[]).includes(f.key)}
            />
          ))}
        </div>

        {settlement && settlement.lines.length > 0 && (
          <div className="flex items-start gap-2 text-sm text-muted-foreground">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-medium text-foreground">{t("settlementTitle")}</p>
              {settlement.lines.map((s) => (
                <p key={s.method}>
                  {s.method}: {s.time}
                </p>
              ))}
              {settlement.note && (
                <p className="text-xs text-muted-foreground/80">{settlement.note}</p>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
