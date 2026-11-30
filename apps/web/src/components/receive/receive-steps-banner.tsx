"use client";

import { useTranslations } from "next-intl";

export function ReceiveStepsBanner() {
  const t = useTranslations("receiveInstructions");

  const steps = [
    { num: 1, label: t("step1Label"), body: t("step1Body") },
    { num: 2, label: t("step2Label"), body: t("step2Body") },
    { num: 3, label: t("step3Label"), body: t("step3Body") },
  ];

  return (
    <>
      {/* TODO-ADVOGADO */}
      <section className="space-y-3" data-testid="receive-steps-banner">
        <h2 className="font-serif text-lg font-bold text-foreground">
          {t("howItWorksTitle")}
        </h2>
        <ol className="divide-y divide-border rounded-2xl border border-border bg-card shadow-2xs">
          {steps.map((step) => (
            <li key={step.num} className="flex items-start gap-3 px-4 py-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-semibold text-primary">
                {step.num}
              </span>
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {step.label}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-foreground">
                  {step.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
