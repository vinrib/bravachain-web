"use client";

import { useTranslations } from "next-intl";
import { formatFraction, formatInboundMoney } from "@/lib/statement/display";
import type { StatementInbound } from "@/lib/statement/types";
import { cn } from "@/lib/utils";

/** The six lines of a payment received from abroad, as the API sent them. */
export function InboundAmounts({
  inbound,
  netLabel,
  className,
}: {
  inbound: StatementInbound;
  netLabel: string;
  className?: string;
}) {
  const t = useTranslations("inboundReceipt");
  const { commissionFixed: fixed } = inbound;
  const terms = `(${formatFraction(inbound.commissionPercent)} + ${formatInboundMoney(fixed.amount, fixed.currency)})`;

  return (
    <dl className={cn("space-y-2.5", className)}>
      <Line label={t("method")}>{t(`methods.${inbound.method ?? "OTHER"}`)}</Line>
      <Line label={t("foreignAmount")}>
        {formatInboundMoney(inbound.foreignAmount, inbound.foreignCurrency)}
      </Line>
      <Line label={t("rate")}>{formatInboundMoney(inbound.rate, "BRL", 4)}</Line>
      <Line label={t("gross")}>{formatInboundMoney(inbound.grossBrl, "BRL")}</Line>
      <Line
        label={
          <>
            {t("commission")} <span className="block sm:inline">{terms}</span>
          </>
        }
      >
        − {formatInboundMoney(inbound.commissionBrl, "BRL")}
      </Line>
      <Line label={netLabel} strong>
        {formatInboundMoney(inbound.netBrl, "BRL")}
      </Line>
    </dl>
  );
}

function Line({
  label,
  strong = false,
  children,
}: {
  label: React.ReactNode;
  strong?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 text-sm",
        strong && "border-t border-border pt-2.5",
      )}
    >
      <dt className={strong ? "font-semibold text-foreground" : "text-muted-foreground"}>
        {label}
      </dt>
      <dd
        className={cn(
          "shrink-0 whitespace-nowrap text-right tabular-nums text-foreground",
          strong ? "text-base font-bold" : "font-medium",
        )}
      >
        {children}
      </dd>
    </div>
  );
}
