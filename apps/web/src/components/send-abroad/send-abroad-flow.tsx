"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { StepProgress } from "@/components/send/step-progress";
import { Card } from "@/components/ui/card";
import { getQuote } from "@/lib/send-abroad/api";
import type { AttemptStore, SendAttempt } from "@/lib/send-abroad/attempt";
import { failureReason, type FailureReason } from "@/lib/send-abroad/errors";
import { amountToNumber } from "@/lib/send-abroad/format";
import type { Quote } from "@/lib/send-abroad/types";
import { AmountStep } from "./amount-step";
import { BeneficiaryStep, emptyBeneficiary, type Beneficiary } from "./beneficiary-step";
import { InvoiceStep, type Invoice } from "./invoice-step";
import { PageHeader, PlatformNotice } from "./parts";
import { PurposeStep, type Purpose } from "./purpose-step";
import { QuoteSummary } from "./quote-summary";
import { ReviewStep } from "./review-step";
import { useRequest } from "./use-request";

const STEPS = ["amount", "beneficiary", "purpose", "invoice", "review"] as const;
type Step = (typeof STEPS)[number];

/** Avenia may only quote with the purpose, which comes two steps later. */
export const quoteWaitsForPurpose = (reason: FailureReason) =>
  reason === "purposeRequired" || reason === "notAccepted";

/** The five steps. What is typed stays in memory: a reload starts over. */
export function SendAbroadFlow({
  store,
  usdLocked,
  onUnresolved,
}: {
  store: AttemptStore;
  usdLocked: boolean;
  onUnresolved: (attempt: SendAttempt, reason: FailureReason | null) => void;
}) {
  const t = useTranslations("sendAbroad");
  const [step, setStep] = useState<Step>("amount");
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("");
  const [beneficiary, setBeneficiary] = useState<Beneficiary>(emptyBeneficiary);
  const [band, setBand] = useState<string | null>(null);
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const [purposeCleared, setPurposeCleared] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  /** Avenia refused to quote without the purpose: from then on it goes along. */
  const [needsPurpose, setNeedsPurpose] = useState(false);

  const outputAmount = amountToNumber(amount);
  const locked = usdLocked && currency === "USD";
  const input = outputAmount && !locked ? { outputCurrency: currency, outputAmount } : null;

  /** The codes are of one range: with another one, the choice is made again. */
  function noteBand(next: string | null) {
    setBand(next);
    if (next && purpose?.band && purpose.band !== next) {
      setPurpose(null);
      setPurposeCleared(true);
    }
  }

  const quoteInput =
    input && needsPurpose && purpose ? { ...input, purposeCode: purpose.code } : input;
  const { state: quote, reload } = useRequest<Quote>(
    quoteInput && step !== "review" ? JSON.stringify(quoteInput) : null,
    async (signal) => {
      try {
        const result = await getQuote(quoteInput!, signal);
        if (!signal.aborted) noteBand(result.purposeCodeBand);
        return result;
      } catch (error) {
        if (!signal.aborted && quoteWaitsForPurpose(failureReason(error))) setNeedsPurpose(true);
        throw error;
      }
    },
    500,
  );

  const panel = useRef<HTMLDivElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    panel.current?.focus();
  }, [step]);

  const index = STEPS.indexOf(step);
  const back = () => setStep(STEPS[index - 1]!);
  const next = () => setStep(STEPS[index + 1]!);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title={t("title")} subtitle={t(`stepSubtitle.${step}`)} />
      <StepProgress
        steps={STEPS.map((name) => t(`steps.${name}`))}
        current={index}
        stepOfLabel={t("stepOf", { n: index + 1, total: STEPS.length })}
      />
      <div ref={panel} tabIndex={-1} className="outline-none">
        {step === "review" && input && purpose && invoice ? (
          <ReviewStep
            store={store}
            input={input}
            beneficiary={beneficiary}
            purpose={purpose}
            invoice={invoice}
            onBack={back}
            onPickPurpose={(newBand) => {
              if (newBand) noteBand(newBand);
              setStep("purpose");
            }}
            onChangeInvoice={() => {
              setInvoice(null);
              setStep("invoice");
            }}
            onUnresolved={onUnresolved}
          />
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Card className="p-5 sm:p-6">
              {step === "amount" && (
                <AmountStep
                  currency={currency}
                  amount={amount}
                  onChange={(change) => {
                    setCurrency(change.currency);
                    setAmount(change.amount);
                  }}
                  locked={locked}
                  quote={input ? quote : null}
                  onNext={next}
                />
              )}
              {step === "beneficiary" && (
                <BeneficiaryStep
                  currency={currency}
                  value={beneficiary}
                  onChange={setBeneficiary}
                  onBack={back}
                  onNext={next}
                />
              )}
              {step === "purpose" && (
                <PurposeStep
                  band={band}
                  value={purpose}
                  cleared={purposeCleared}
                  onChange={(chosen) => {
                    setPurpose(chosen);
                    setPurposeCleared(false);
                  }}
                  onBack={back}
                  onNext={next}
                />
              )}
              {step === "invoice" && (
                <InvoiceStep value={invoice} onChange={setInvoice} onBack={back} onNext={next} />
              )}
            </Card>
            <QuoteSummary input={input} quote={quote} onRetry={reload} />
          </div>
        )}
      </div>
      <PlatformNotice />
    </div>
  );
}
