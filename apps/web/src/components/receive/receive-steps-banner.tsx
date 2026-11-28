"use client";

import { useTranslations } from "next-intl";
import { Card, CardContent } from "@/components/ui/card";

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
      <Card data-testid="receive-steps-banner">
        <CardContent className="pt-5">
          <p className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("howItWorksTitle")}
          </p>
          <ol className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {steps.map((step) => (
              <li
                key={step.num}
                className="flex flex-col gap-1.5 rounded-xl border border-border/80 bg-muted/40 p-3.5"
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-semibold text-primary">
                    {step.num}
                  </span>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-foreground">
                    {step.label}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </>
  );
}
