"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatInboundMoney } from "@/lib/statement/display";
import type { StatementRow } from "@/lib/statement/types";
import { cn } from "@/lib/utils";
import { InboundAmounts } from "./inbound-amounts";

/**
 * Wraps the summary of a payment received from abroad. With `inbound`, the whole
 * summary is a button that opens the amounts; without it, only the summary shows.
 */
export function WireInRow({ row, children }: { row: StatementRow; children: React.ReactNode }) {
  const t = useTranslations("inboundReceipt");
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const { inbound } = row;
  if (!inbound) return <div>{children}</div>;

  return (
    <div>
      <div className="relative">
        {children}
        {/* Laid over the summary, so that the click area is the whole row. */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? detailsId : undefined}
          aria-label={t("toggle", { amount: formatInboundMoney(inbound.netBrl, "BRL") })}
          onClick={() => setOpen((current) => !current)}
          className="absolute inset-0 flex items-center justify-end px-3 text-muted-foreground hover:bg-foreground/[0.03] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-7"
        >
          <ChevronDown
            className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </div>

      {open && (
        <div id={detailsId} className="space-y-4 px-4 pb-5 pt-1 sm:max-w-xl sm:pl-[68px]">
          <InboundAmounts inbound={inbound} netLabel={t("net")} />
          <Button asChild variant="secondary" className="w-full sm:w-auto">
            <Link href={`/extrato/comprovante/${encodeURIComponent(row.id)}`}>{t("open")}</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
