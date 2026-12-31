"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useLocale } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { controlClass, controlFocusClass, Field, fieldAria } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { useBalance } from "@/lib/hooks";
import {
  currencyFormat,
  formatAmount,
  intlLocale,
  maskAmount,
  payoutCurrencies,
} from "@/lib/send-abroad/format";
import type { Quote } from "@/lib/send-abroad/types";
import { cn } from "@/lib/utils";
import { ACCOUNT_STATUS_PATH, Notice, StepActions } from "./parts";
import { quoteWaitsForPurpose } from "./send-abroad-flow";
import type { RequestState } from "./use-request";

export function AmountStep({
  currency,
  amount,
  onChange,
  locked,
  quote,
  onNext,
}: {
  currency: string;
  amount: string;
  onChange: (value: { currency: string; amount: string }) => void;
  /** Avenia has not enabled this currency for the account. */
  locked: boolean;
  /** `null` while there is nothing to quote. */
  quote: RequestState<Quote> | null;
  onNext: () => void;
}) {
  const t = useTranslations("sendAbroad");
  const { locale } = useLocale();
  const balance = useBalance();
  const { symbol, decimals } = currencyFormat(currency);

  const currencies = useMemo(() => {
    const names = new Intl.DisplayNames([intlLocale(locale)], { type: "currency" });
    return payoutCurrencies.map((code) => ({ value: code, label: `${code} · ${names.of(code)}` }));
  }, [locale]);

  const total = quote?.status === "ready" ? quote.data.inputAmount : null;
  // Only a warning: the API is the one that says whether the balance is enough.
  const low = total !== null && balance.data !== null && total > balance.data.available;
  const canGoOn =
    quote?.status === "ready" || (quote?.status === "error" && quoteWaitsForPurpose(quote.reason));

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (canGoOn) onNext();
      }}
    >
      <Field id="send-currency" label={t("amount.currency")} strong>
        <Select
          {...fieldAria("send-currency", {})}
          options={currencies}
          value={currency}
          onValueChange={(code) =>
            onChange({ currency: code, amount: maskAmount(amount, currencyFormat(code).decimals) })
          }
        />
      </Field>
      {locked && (
        <Notice
          tone="alert"
          action={
            <Button asChild variant="secondary">
              <Link href={ACCOUNT_STATUS_PATH}>{t("openAccountStatus")}</Link>
            </Button>
          }
        >
          {t("amount.usdLocked")}
        </Notice>
      )}

      <Field id="send-amount" label={t("amount.receives")} strong>
        <div
          className={cn(
            controlClass,
            "flex h-14 items-center gap-2 px-3.5 focus-within:ring-2 focus-within:ring-ring",
          )}
        >
          <span className="text-base text-muted-foreground" aria-hidden="true">
            {symbol}
          </span>
          <input
            {...fieldAria("send-amount", {})}
            className={cn(
              "min-w-0 flex-1 bg-transparent text-xl font-bold tabular-nums text-foreground outline-none",
              controlFocusClass,
              "focus-visible:ring-0",
            )}
            inputMode="decimal"
            autoComplete="off"
            placeholder={decimals ? "0,00" : "0"}
            value={amount}
            onChange={(event) =>
              onChange({ currency, amount: maskAmount(event.target.value, decimals, amount) })
            }
          />
        </div>
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 px-4 py-3 text-sm">
        <div>
          <p className="text-[13px] text-muted-foreground">{t("amount.from")}</p>
          <p className="font-semibold text-foreground">{t("amount.fromBalance")}</p>
        </div>
        <div className="text-right">
          <p className="text-[13px] text-muted-foreground">{t("balance")}</p>
          <p className="font-semibold tabular-nums text-foreground">
            {balance.data ? formatAmount(balance.data.available, "BRL") : "—"}
          </p>
        </div>
      </div>
      {low && <Notice>{t("amount.lowBalance")}</Notice>}

      <StepActions hint={!quote && !locked ? t("amount.typeAmount") : null}>
        <Button type="submit" disabled={!canGoOn}>
          {t("continue")}
        </Button>
      </StepActions>
    </form>
  );
}
