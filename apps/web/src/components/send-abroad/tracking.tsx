"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useLocale } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/state";
import { StatusBadge } from "@/components/ui/status-badge";
import { getPayout, receiptUrl } from "@/lib/send-abroad/api";
import { failureReason, type FailureReason } from "@/lib/send-abroad/errors";
import { formatAmount, formatWhen } from "@/lib/send-abroad/format";
import type { Payout } from "@/lib/send-abroad/types";
import { HelpLink, Loading, NotEnabled, Notice, PageHeader, PlatformNotice, Row, Unavailable } from "./parts";
import { FeeRows } from "./quote-summary";

const POLL_MS = 10_000;

const TONES = {
  PENDING: "processing",
  PROCESSING: "processing",
  COMPLETED: "success",
  FAILED: "error",
  RETURNED: "processing",
} as const;
type Status = keyof typeof TONES;

/** A status this screen does not know is one that is not over yet. */
const statusOf = (payout: Payout): Status =>
  payout.status in TONES ? (payout.status as Status) : "PROCESSING";
const isMoving = (payout: Payout) => ["PENDING", "PROCESSING"].includes(statusOf(payout));

/** Asking again would not help. */
const FINAL_REASONS: FailureReason[] = ["notFound", "disabled", "notEnabled", "session"];

/** Follows the send. Nothing is asked while the tab is hidden. */
function usePayout(id: string) {
  const [payout, setPayout] = useState<Payout | null>(null);
  const [reason, setReason] = useState<FailureReason | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | null = null;

    function stop() {
      clearTimeout(timer);
      request?.abort();
      request = null;
    }
    async function ask() {
      stop();
      if (document.hidden) return;
      const { signal } = (request = new AbortController());
      let again: boolean;
      try {
        const latest = await getPayout(id, signal);
        if (signal.aborted) return;
        setPayout(latest);
        setReason(null);
        again = isMoving(latest);
      } catch (error) {
        if (signal.aborted) return;
        const why = failureReason(error);
        setReason(why);
        again = !FINAL_REASONS.includes(why);
      }
      if (again) timer = setTimeout(ask, POLL_MS);
    }
    // Also when it is over: a payment that was made can still come back.
    const onVisibility = () => (document.hidden ? stop() : void ask());

    void ask();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [id, round]);

  return { payout, reason, reload: () => setRound((current) => current + 1) };
}

export function Tracking({ id }: { id: string }) {
  const t = useTranslations("sendAbroad");
  const { payout, reason, reload } = usePayout(id);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("tracking.title")} />
      {payout ? (
        <Details payout={payout} stale={reason !== null} />
      ) : reason === null ? (
        <Loading />
      ) : reason === "disabled" ? (
        <Unavailable />
      ) : reason === "notEnabled" || reason === "accountNotReady" ? (
        <NotEnabled />
      ) : (
        <ErrorState message={t(`errors.${reason}`)} onRetry={reload} retryLabel={t("retry")} />
      )}
      <PlatformNotice />
    </div>
  );
}

function Details({ payout, stale }: { payout: Payout; stale: boolean }) {
  const t = useTranslations("sendAbroad");
  const { locale } = useLocale();
  const status = statusOf(payout);
  const said =
    payout.message ||
    (status === "PROCESSING" && t("tracking.processingBody")) ||
    (status === "COMPLETED" && t("tracking.completedBody"));

  return (
    <>
      <Card className="space-y-4 p-5 sm:p-6">
        <div aria-live="polite" className="space-y-3">
          <p className="font-serif text-[28px] font-bold tabular-nums text-foreground">
            {formatAmount(payout.outputAmount, payout.outputCurrency)}
          </p>
          <StatusBadge label={t(`tracking.${status}`)} tone={TONES[status]} />
          {said && <p className="text-sm text-foreground">{said}</p>}
        </div>
        <p className="text-[13px] text-muted-foreground">
          {t("tracking.updated", { when: formatWhen(payout.updatedAt, locale) })}
        </p>
        {stale && <Notice>{t("tracking.stale")}</Notice>}
        <div className="flex flex-wrap gap-3">
          {status === "COMPLETED" && (
            <Button asChild>
              <a href={receiptUrl(payout.id)} download>
                {t("tracking.receipt")}
              </a>
            </Button>
          )}
          {(status === "FAILED" || status === "RETURNED") && <HelpLink />}
          <Button asChild variant="secondary">
            <Link href="/extrato">{t("tracking.statement")}</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/enviar-exterior">{t("tracking.newSend")}</Link>
          </Button>
        </div>
      </Card>

      <Card className="space-y-4 p-5 sm:p-6">
        <h2 className="text-base font-bold text-foreground">{t("tracking.summary")}</h2>
        <dl className="space-y-2.5">
          <FeeRows fees={payout.fees} />
          {/* A send that did not go out has its total too, but nothing is debited. */}
          <Row label={t("tracking.total")} strong>
            {formatAmount(payout.debitAmountBrl, "BRL")}
          </Row>
          {payout.purposeCode && <Row label={t("tracking.purpose")}>{payout.purposeCode}</Row>}
          {payout.paymentReference && (
            <Row label={t("review.reference")} wrap>
              {payout.paymentReference}
            </Row>
          )}
          <Row label={t("tracking.requested")}>{formatWhen(payout.createdAt, locale)}</Row>
          <Row label={t("tracking.identifier")} wrap>
            <span className="break-all font-mono text-[13px]">{payout.id}</span>
          </Row>
        </dl>
      </Card>
    </>
  );
}
