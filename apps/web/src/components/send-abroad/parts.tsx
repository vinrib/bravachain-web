"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CircleAlert, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { helpCenterUrl } from "@/lib/onboarding/public-links";
import { cn } from "@/lib/utils";

export const ACCOUNT_STATUS_PATH = "/configuracoes/verificacao";
export const trackingPath = (id: string) => `/enviar-exterior/${encodeURIComponent(id)}`;

/** Message inside a step. `alert` is read out at once by screen readers. */
export function Notice({
  tone = "info",
  children,
  action,
}: {
  tone?: "info" | "alert";
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const Icon = tone === "alert" ? CircleAlert : Info;
  return (
    <div
      role={tone === "alert" ? "alert" : "status"}
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border px-3.5 py-3 text-sm sm:flex-row sm:items-center",
        tone === "alert" ? "bg-destructive/5 text-foreground" : "bg-muted/40 text-muted-foreground",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Icon
          className={cn("mt-0.5 h-4 w-4 shrink-0", tone === "alert" && "text-destructive")}
          aria-hidden="true"
        />
        <p className="min-w-0">{children}</p>
      </div>
      {action}
    </div>
  );
}

export function Loading() {
  const t = useTranslations("sendAbroad");
  return (
    <div role="status" className="flex items-center gap-2.5 py-6 text-sm text-muted-foreground">
      <Spinner size="sm" />
      {t("loading")}
    </div>
  );
}

/** Label on the left and value on the right. */
export function Row({
  label,
  strong = false,
  wrap = false,
  children,
}: {
  label: string;
  strong?: boolean;
  /** For text. An amount stays in one line, together with its symbol. */
  wrap?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "text-right tabular-nums text-foreground",
          wrap ? "min-w-0 break-words" : "shrink-0 whitespace-nowrap",
          strong ? "text-base font-bold" : "font-medium",
        )}
      >
        {children}
      </dd>
    </div>
  );
}

export function StepActions({
  onBack,
  hint,
  children,
}: {
  onBack?: () => void;
  /** Why the main button is off. */
  hint?: string | null;
  children?: React.ReactNode;
}) {
  const t = useTranslations("sendAbroad");
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
      {onBack && (
        <Button type="button" variant="secondary" className="mr-auto" onClick={onBack}>
          {t("back")}
        </Button>
      )}
      {hint && <span className="text-[13px] text-muted-foreground">{hint}</span>}
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <h1 className="font-serif text-[30px] font-bold leading-tight text-foreground">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

export function PlatformNotice() {
  const t = useTranslations("sendAbroad");
  return (
    <p className="border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
      {t("platformNotice")}
    </p>
  );
}

export function HelpLink() {
  const t = useTranslations("sendAbroad");
  const url = helpCenterUrl();
  if (!url) return null;
  return (
    <Button asChild variant="secondary">
      <a href={url} target="_blank" rel="noreferrer">
        {t("helpCenter")}
      </a>
    </Button>
  );
}

export function Unavailable() {
  const t = useTranslations("sendAbroad.entry");
  return (
    <Card className="flex flex-col gap-2 p-6">
      <h2 className="text-base font-bold text-foreground">{t("disabledTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("disabledBody")}</p>
    </Card>
  );
}

export function NotEnabled() {
  const t = useTranslations("sendAbroad");
  return (
    <Card className="flex flex-col items-start gap-3 p-6">
      <h2 className="text-base font-bold text-foreground">{t("entry.blockedTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("entry.blockedBody")}</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href={ACCOUNT_STATUS_PATH}>{t("openAccountStatus")}</Link>
        </Button>
        <HelpLink />
      </div>
    </Card>
  );
}
