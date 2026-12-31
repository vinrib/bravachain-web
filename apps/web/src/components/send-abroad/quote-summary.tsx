"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatAmount } from "@/lib/send-abroad/format";
import type { FeeLine, Quote, QuoteInput } from "@/lib/send-abroad/types";
import { Loading, Notice, Row } from "./parts";
import type { RequestState } from "./use-request";

/** Fee lines as the API gives them, never added up here. The ones of zero are left out. */
export function FeeRows({ fees }: { fees: FeeLine[] }) {
  return fees
    .filter((fee) => fee.amount !== 0)
    .map((fee, index) => (
      <Row key={`${index}:${fee.label}`} label={fee.label}>
        {formatAmount(fee.amount, fee.currency)}
      </Row>
    ));
}

export function QuoteSummary({
  input,
  quote,
  onRetry,
}: {
  input: QuoteInput | null;
  quote: RequestState<Quote>;
  onRetry: () => void;
}) {
  const t = useTranslations("sendAbroad");
  return (
    <Card className="space-y-4 p-5" aria-live="polite">
      <h2 className="text-base font-bold text-foreground">{t("summary.title")}</h2>
      {!input ? (
        <p className="text-sm text-muted-foreground">{t("summary.empty")}</p>
      ) : quote.status === "loading" ? (
        <Loading />
      ) : quote.status === "error" ? (
        <QuoteError reason={quote.reason} onRetry={onRetry} />
      ) : (
        <>
          <dl className="space-y-2.5">
            <Row label={t("summary.receives")}>
              {formatAmount(quote.data.outputAmount, quote.data.outputCurrency)}
            </Row>
            <FeeRows fees={quote.data.fees} />
            {quote.data.inputAmount !== null && (
              <div className="border-t border-border pt-2.5">
                <Row label={t("summary.total")} strong>
                  {formatAmount(quote.data.inputAmount, "BRL")}
                </Row>
              </div>
            )}
          </dl>
          {quote.data.inputAmount === null && (
            <p className="text-sm text-muted-foreground">{t("summary.afterPurpose")}</p>
          )}
          <p className="text-[13px] text-muted-foreground">
            {t("amount.finalNote")} {t("processedByAvenia")}
          </p>
        </>
      )}
    </Card>
  );
}

function QuoteError({
  reason,
  onRetry,
}: {
  reason: Extract<RequestState<Quote>, { status: "error" }>["reason"];
  onRetry: () => void;
}) {
  const t = useTranslations("sendAbroad");
  if (reason === "purposeRequired") {
    return <p className="text-sm text-muted-foreground">{t("summary.afterPurpose")}</p>;
  }
  if (reason === "notAccepted") return <Notice>{t("summary.notAccepted")}</Notice>;
  return (
    <div className="space-y-3">
      <Notice tone="alert">{t(`errors.${reason}`)}</Notice>
      <Button type="button" variant="secondary" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}
