"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useLocale } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { pickLocalizedCatalogText } from "@/lib/receive/purpose-format";
import { getQuote, listPayouts } from "@/lib/send-abroad/api";
import { startAttempt, type AttemptStore, type SendAttempt } from "@/lib/send-abroad/attempt";
import type { FailureReason } from "@/lib/send-abroad/errors";
import { formatAmount } from "@/lib/send-abroad/format";
import type { Quote, QuoteInput } from "@/lib/send-abroad/types";
import type { Beneficiary } from "./beneficiary-step";
import type { Invoice } from "./invoice-step";
import { Loading, Notice, Row, StepActions, trackingPath } from "./parts";
import type { Purpose } from "./purpose-step";
import { FeeRows } from "./quote-summary";
import { useRequest } from "./use-request";

/** Seconds left, counted from when the quote got here. */
function useSecondsLeft(quote: { quote: Quote; at: number } | null): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!quote) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [quote]);
  if (!quote) return 0;
  // `now` may still be of the quote before this one.
  const passed = Math.max(0, now - quote.at);
  return Math.max(0, Math.ceil(quote.quote.validForSeconds - passed / 1000));
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function ReviewStep({
  store,
  input,
  beneficiary,
  purpose,
  invoice,
  onBack,
  onPickPurpose,
  onChangeInvoice,
  onUnresolved,
}: {
  store: AttemptStore;
  input: QuoteInput;
  beneficiary: Beneficiary;
  purpose: Purpose;
  invoice: Invoice;
  onBack: () => void;
  /** With the new range, when that is why. */
  onPickPurpose: (band: string | null) => void;
  onChangeInvoice: () => void;
  onUnresolved: (attempt: SendAttempt, reason: FailureReason | null) => void;
}) {
  const t = useTranslations("sendAbroad");
  const { locale } = useLocale();
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const [failure, setFailure] = useState<FailureReason | "storageBlocked" | null>(null);
  /** The quote that came with a 409, in place of the loaded one. */
  const [changed, setChanged] = useState<{ quote: Quote; at: number } | null>(null);

  const { state, reload } = useRequest("review", async (signal) => {
    const [quote, payouts] = await Promise.all([
      getQuote({ ...input, purposeCode: purpose.code }, signal),
      listPayouts(signal),
    ]);
    return { quote, knownIds: payouts.map(({ id }) => id) };
  });
  const [loadedQuote, setLoadedQuote] = useState<{ quote: Quote; at: number } | null>(null);
  if (state.status === "ready" && loadedQuote?.quote !== state.data.quote) {
    setLoadedQuote({ quote: state.data.quote, at: state.at });
  }
  const current = changed ?? (state.status === "ready" ? loadedQuote : null);
  const left = useSecondsLeft(current);
  const quote = current?.quote ?? null;
  const total = quote?.inputAmount ?? null;
  const newBand =
    quote?.purposeCodeBand && purpose.band && quote.purposeCodeBand !== purpose.band
      ? quote.purposeCodeBand
      : null;

  function refresh() {
    setChanged(null);
    setFailure(null);
    reload();
  }

  async function confirm() {
    if (busy.current || !current || total === null || state.status !== "ready") return;
    // A tab in the background may be late to notice.
    if (Date.now() - current.at >= current.quote.validForSeconds * 1000) return refresh();
    busy.current = true;
    setSending(true);
    setFailure(null);
    const reference = beneficiary.reference.trim();
    const result = await startAttempt(
      store,
      {
        ...input,
        purposeCode: purpose.code,
        beneficiaryId: beneficiary.registered!.id,
        documentId: invoice.documentId,
        ...(reference && { paymentReference: reference }),
        maxDebitAmountBrl: total,
      },
      state.data.knownIds,
    );
    // Still busy: the page is about to change.
    if (result.kind === "tracked") return router.push(trackingPath(result.id));
    if (result.kind === "unresolved") return onUnresolved(result.attempt, result.reason);
    busy.current = false;
    setSending(false);
    setFailure(result.kind === "storageBlocked" ? "storageBlocked" : result.reason);
    if (result.kind === "rejected" && result.reason === "quoteChanged") {
      if (result.quote) setChanged({ quote: result.quote, at: Date.now() });
      else {
        setChanged(null);
        reload();
      }
    }
  }

  const loadFailure = state.status === "error" ? state.reason : null;
  const asksFor = failure ?? loadFailure;
  const fix =
    asksFor === "purposeRequired" ? (
      <Button variant="secondary" onClick={() => onPickPurpose(null)}>
        {t("review.pickPurpose")}
      </Button>
    ) : asksFor === "documentNotReady" ? (
      <Button variant="secondary" onClick={onChangeInvoice}>
        {t("review.changeInvoice")}
      </Button>
    ) : undefined;

  const { form } = beneficiary;
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="p-5 sm:p-6">
        <dl className="space-y-5">
          <Item label={t("review.from")}>{t("review.balanceAccount")}</Item>
          <Item label={t("review.to")}>
            {form.beneficiaryName.trim()}
            <span className="block text-[13px] font-normal text-muted-foreground">
              {t("review.bankLine", {
                bank: form.bankName.trim(),
                bic: form.bic.replace(/\s/g, "").toUpperCase(),
                last: form.accountValue.replace(/\s/g, "").slice(-4),
              })}
            </span>
          </Item>
          <Item label={t("review.receives")}>
            {formatAmount(input.outputAmount, input.outputCurrency)}
          </Item>
          <Item label={t("review.purpose")}>
            {pickLocalizedCatalogText(purpose.description, locale)} · {purpose.code}
          </Item>
          <Item label={t("review.invoice")}>{invoice.name}</Item>
          {beneficiary.reference.trim() && (
            <Item label={t("review.reference")}>{beneficiary.reference.trim()}</Item>
          )}
        </dl>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="text-base font-bold text-foreground">{t("review.confirmTitle")}</h2>
        {!changed && state.status === "loading" && <Loading />}
        {quote && (
          <dl className="space-y-2.5">
            <Row label={t("summary.receives")}>
              {formatAmount(quote.outputAmount, quote.outputCurrency)}
            </Row>
            <FeeRows fees={quote.fees} />
            {total !== null && (
              <div className="border-t border-border pt-2.5">
                <Row label={t("summary.total")} strong>
                  {formatAmount(total, "BRL")}
                </Row>
              </div>
            )}
          </dl>
        )}
        {quote && total === null && <Notice tone="alert">{t("summary.noTotal")}</Notice>}
        {loadFailure && !changed && (
          <Notice tone="alert" action={fix}>
            {t(`errors.${loadFailure}`)}
          </Notice>
        )}
        {failure === "storageBlocked" ? (
          <Notice tone="alert">{t("review.storageBlocked")}</Notice>
        ) : (
          failure && (
            <Notice tone="alert" action={fix}>
              {t("review.nothingDebited")} {t(`errors.${failure}`)}
            </Notice>
          )
        )}
        {newBand && (
          <Notice
            tone="alert"
            action={
              <Button variant="secondary" onClick={() => onPickPurpose(newBand)}>
                {t("review.pickPurpose")}
              </Button>
            }
          >
            {t("review.bandChanged")}
          </Notice>
        )}

        {quote && !sending && (
          <div className="space-y-1 rounded-xl bg-muted/40 px-4 py-3">
            <p className="flex justify-between text-sm font-semibold text-foreground">
              <span>{t(left > 0 ? "review.quote" : "review.quoteExpired")}</span>
              <span className="tabular-nums" aria-hidden="true">
                {clock(left)}
              </span>
            </p>
            <p className="text-[13px] text-muted-foreground">
              {t(left > 0 ? "review.live" : "review.expired")}
            </p>
          </div>
        )}
        {sending && (
          <p role="status" className="flex items-center gap-2 text-sm text-foreground">
            <Spinner size="sm" />
            {t("review.sending")}
          </p>
        )}

        <StepActions onBack={sending ? undefined : onBack}>
          {!newBand &&
            (sending || (quote && total !== null && left > 0) ? (
              <Button onClick={confirm} disabled={sending}>
                {t("review.confirm")}
              </Button>
            ) : (
              <Button onClick={refresh} disabled={!changed && state.status === "loading"}>
                {t("review.refresh")}
              </Button>
            ))}
        </StepActions>
        <p className="text-[13px] text-muted-foreground">{t("processedByAvenia")}</p>
      </Card>
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-semibold text-foreground">{children}</dd>
    </div>
  );
}
