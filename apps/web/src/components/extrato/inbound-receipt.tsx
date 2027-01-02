"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, Download } from "lucide-react";
import { endpoints } from "@bravachain/api-client";
import { PlatformNotice } from "@/components/send-abroad/parts";
import { useRequest } from "@/components/send-abroad/use-request";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { ErrorState } from "@/components/ui/state";
import { StatusBadge } from "@/components/ui/status-badge";
import { apiFetch } from "@/lib/client-api";
import { formatCnpj } from "@/lib/company/format";
import { parseOnboardingCompany } from "@/lib/company/validate";
import { getInboundRow, inboundReceiptPdfUrl } from "@/lib/statement/api";
import { BRASILIA_TIME_ZONE, formatRowDate } from "@/lib/statement/display";
import type { StatementInbound, StatementRow } from "@/lib/statement/types";
import { InboundAmounts } from "./inbound-amounts";

const STATEMENT_PATH = "/extrato";

/** Receipt of a payment received from abroad. It never names who paid. */
export function InboundReceipt({ id }: { id: string }) {
  const t = useTranslations("inboundReceipt");
  const { state, reload } = useRequest(id, (signal) => getInboundRow(id, signal));

  const notFound =
    (state.status === "ready" && !state.data.inbound) ||
    (state.status === "error" && state.reason === "notFound");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {notFound ? (
        <Card className="flex flex-col items-center gap-4 p-8 text-center">
          <h1 className="font-serif text-xl font-bold text-foreground">{t("notFound")}</h1>
          <Button asChild variant="secondary">
            <Link href={STATEMENT_PATH}>{t("back")}</Link>
          </Button>
        </Card>
      ) : (
        <>
          <Link
            href={STATEMENT_PATH}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t("back")}
          </Link>
          {state.status === "ready" && state.data.inbound ? (
            <Receipt row={state.data} inbound={state.data.inbound} />
          ) : state.status === "error" ? (
            <ErrorState message={t("loadError")} onRetry={reload} retryLabel={t("retry")} />
          ) : (
            <div role="status" className="flex items-center gap-2.5 py-6 text-sm text-muted-foreground">
              <Spinner size="sm" />
              {t("loading")}
            </div>
          )}
        </>
      )}
      <PlatformNotice />
    </div>
  );
}

function Receipt({ row, inbound }: { row: StatementRow; inbound: StatementInbound }) {
  const t = useTranslations("inboundReceipt");
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold leading-tight text-foreground sm:text-[30px]">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("when", formatRowDate(row.createdAt, BRASILIA_TIME_ZONE))}
          </p>
        </div>
        <StatusBadge label={t("completed")} tone="success" solid />
      </div>

      <Receiver />

      <Card className="space-y-4 p-5 sm:p-6">
        <InboundAmounts inbound={inbound} netLabel={t("credited")} />
        <p className="break-all border-t border-border pt-4 text-xs text-muted-foreground">
          {t("identifier", { id: row.id })}
        </p>
      </Card>

      <Button asChild className="w-full sm:w-auto">
        <a href={inboundReceiptPdfUrl(row.id)} download>
          <Download className="h-4 w-4" aria-hidden="true" />
          {t("download")}
        </a>
      </Button>
    </>
  );
}

async function getCompany(signal: AbortSignal) {
  const company = parseOnboardingCompany(
    await apiFetch<unknown>(endpoints.onboarding.company, { signal }),
  );
  if (!company) throw new Error("unreadable company");
  return company;
}

/** The company of the account. If it does not load, the rest of the receipt still shows. */
function Receiver() {
  const t = useTranslations("inboundReceipt");
  const { state } = useRequest("company", getCompany);
  return (
    <Card className="space-y-3 p-5 sm:p-6">
      <h2 className="text-base font-bold text-foreground">{t("receiver")}</h2>
      {state.status === "loading" ? (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : state.status === "error" ? (
        <p className="text-sm text-muted-foreground">{t("companyError")}</p>
      ) : (
        <dl className="space-y-2.5 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="shrink-0 text-muted-foreground">{t("legalName")}</dt>
            <dd className="min-w-0 break-words text-right font-medium text-foreground">
              {state.data.legalName ?? "—"}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">{t("cnpj")}</dt>
            <dd className="whitespace-nowrap text-right font-medium tabular-nums text-foreground">
              {state.data.cnpj ? formatCnpj(state.data.cnpj) : "—"}
            </dd>
          </div>
        </dl>
      )}
    </Card>
  );
}
