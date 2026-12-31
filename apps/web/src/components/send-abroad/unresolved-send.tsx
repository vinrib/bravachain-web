"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useLocale } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { listPayouts } from "@/lib/send-abroad/api";
import {
  checkAttempt,
  retryAttempt,
  type AttemptStore,
  type SendAttempt,
} from "@/lib/send-abroad/attempt";
import type { FailureReason } from "@/lib/send-abroad/errors";
import { formatAmount, formatWhen } from "@/lib/send-abroad/format";
import { HelpLink, Loading, Notice, Row, trackingPath } from "./parts";
import { useRequest } from "./use-request";

/**
 * A confirmation whose answer never came. It takes the place of the whole flow
 * until its result is known, and never says that the send failed.
 */
export function UnresolvedSend({
  store,
  attempt,
  reason,
  onChange,
}: {
  store: AttemptStore;
  attempt: SendAttempt;
  reason: FailureReason | null;
  /** `null`: the person moves on to another send. */
  onChange: (open: { attempt: SendAttempt; reason: FailureReason | null } | null) => void;
}) {
  const t = useTranslations("sendAbroad");
  const { locale } = useLocale();
  const router = useRouter();
  const [repeating, setRepeating] = useState(false);
  const busy = useRef(false);
  const { state, reload } = useRequest("list", listPayouts);
  const check = state.status === "ready" ? checkAttempt(attempt, state.data, state.at) : null;

  async function repeat() {
    if (busy.current) return;
    busy.current = true;
    setRepeating(true);
    const result = await retryAttempt(store, attempt);
    if (result.kind === "tracked") {
      router.push(trackingPath(result.id));
      return;
    }
    busy.current = false;
    setRepeating(false);
    onChange(
      result.kind === "unresolved"
        ? { attempt: result.attempt, reason: result.reason }
        : { attempt, reason: "unavailable" },
    );
    reload();
  }

  function follow(id: string) {
    store.clear();
    router.push(trackingPath(id));
  }

  const { body } = attempt;
  return (
    <Card className="flex flex-col gap-5 p-5 sm:p-6">
      <div className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">{t("unresolved.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("unresolved.body")}</p>
      </div>

      <dl className="space-y-2 rounded-xl bg-muted/40 p-4">
        <Row label={t("summary.receives")}>{formatAmount(body.outputAmount, body.outputCurrency)}</Row>
        <Row label={t("unresolved.maxTotal")}>{formatAmount(body.maxDebitAmountBrl, "BRL")}</Row>
        {body.paymentReference && (
          <Row label={t("review.reference")} wrap>
            {body.paymentReference}
          </Row>
        )}
      </dl>

      {reason && (
        <Notice tone="alert">
          {t("unresolved.lastTry")} {t(`errors.${reason}`)}
        </Notice>
      )}

      {state.status === "loading" && <Loading />}
      {state.status === "error" && <Notice tone="alert">{t(`errors.${state.reason}`)}</Notice>}
      {check?.match && (
        <Notice
          action={
            <Button onClick={() => follow(check.match!.id)} disabled={repeating}>
              {t("openSend")}
            </Button>
          }
        >
          {t("unresolved.found")}
        </Notice>
      )}
      {check && !check.match && (
        <Notice>{t(check.canDiscard ? "unresolved.canDiscard" : "unresolved.notFound")}</Notice>
      )}
      {check && check.others.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-foreground">{t("unresolved.others")}</h3>
          <ul className="space-y-1 text-sm">
            {check.others.slice(0, 5).map((payout) => (
              <li key={payout.id}>
                <Link href={trackingPath(payout.id)} className="text-primary hover:underline">
                  {formatAmount(payout.outputAmount, payout.outputCurrency)} ·{" "}
                  {formatWhen(payout.createdAt, locale)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!check?.match && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-3">
            <Button onClick={repeat} disabled={repeating}>
              {repeating && <Spinner size="sm" className="text-current" />}
              {t("unresolved.repeat")}
            </Button>
            <Button
              variant="secondary"
              onClick={reload}
              disabled={repeating || state.status === "loading"}
            >
              {t("unresolved.check")}
            </Button>
            {check?.canDiscard && (
              <Button
                variant="ghost"
                disabled={repeating}
                onClick={() => {
                  store.clear();
                  onChange(null);
                }}
              >
                {t("unresolved.discard")}
              </Button>
            )}
            <HelpLink />
          </div>
          <p className="text-[13px] text-muted-foreground">{t("unresolved.repeatHint")}</p>
        </div>
      )}
    </Card>
  );
}
