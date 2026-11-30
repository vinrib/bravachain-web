"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, Copy, Clock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CopyField } from "./copy-field";
import {
  accountFields,
  copyAllText,
  settlementFor,
  WRAPPING_FIELD_KEYS,
} from "@/lib/receive/account-content";
import type { DedicatedAccount } from "@/lib/receive/types";

const MONO_FIELD_KEYS = new Set([
  "accountNumber",
  "routingNumber",
  "iban",
  "swift",
  "reference",
]);

function dateLocaleFor(locale: string): string {
  if (locale === "en") return "en-US";
  if (locale === "es") return "es-ES";
  return "pt-BR";
}

interface AccountCardProps {
  account: DedicatedAccount;
  /** Renders the soft green settlement banner below the account fields card. */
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

  const receiveHeading = t("receiveHeading", { currency: account.currency });
  const receiveSubtitle =
    account.currency === "USD"
      ? t("receiveSubtitleUSD")
      : account.currency === "EUR"
        ? t("receiveSubtitleEUR")
        : t("receiveSubtitleOther", { currency: account.currency });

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
    <div className="space-y-4" data-testid="account-card">
      {/* Section heading + primary pill CTA (stacks full-width on mobile) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-serif text-xl font-bold text-foreground">
            {receiveHeading}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {receiveSubtitle}
            {account.confirmedAt && (
              <>
                {" · "}
                {t("confirmedAt", {
                  date: new Date(account.confirmedAt).toLocaleDateString(
                    dateLocaleFor(locale),
                  ),
                })}
              </>
            )}
          </p>
        </div>

        {fields.length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="accent"
            onClick={copyAll}
            className="w-full gap-2 rounded-full px-5 sm:w-auto sm:shrink-0"
          >
            {copied ? (
              <Check className="h-4 w-4" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            {copied ? t("copiedAll") : t("copyAll")}
          </Button>
        )}
      </div>

      {/* Clean single card with hairline dividers */}
      <Card className="overflow-hidden">
        <div className="divide-y divide-border" data-testid="account-fields-list">
          {fields.map((f) => (
            <CopyField
              key={f.key}
              label={f.label}
              value={f.value}
              dict={fieldDict}
              variant="row"
              mono={MONO_FIELD_KEYS.has(f.key)}
              emphasize={f.key === "reference"}
              wrap={(WRAPPING_FIELD_KEYS as readonly string[]).includes(f.key)}
            />
          ))}
        </div>
      </Card>

      {/* Soft green settlement callout reusing settlementFor() as-is */}
      {settlement && settlement.lines.length > 0 && (
        <div
          data-testid="account-settlement-banner"
          className="space-y-2 rounded-2xl border border-primary/20 bg-primary/[0.07] px-4 py-3.5 text-xs leading-relaxed text-foreground"
        >
          {settlement.lines.map((s) => (
            <div key={s.method} className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <p>
                <span className="font-semibold">
                  {t("settlementTitle")} {s.method}:
                </span>{" "}
                {s.time}
              </p>
            </div>
          ))}
          {settlement.note && (
            <p className="pl-6 text-[11px] text-muted-foreground">
              {settlement.note}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
