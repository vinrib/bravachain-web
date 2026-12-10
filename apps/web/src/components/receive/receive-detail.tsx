"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, RefreshCw, ShieldAlert, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { InstructionsView } from "./instructions-view";
import { StatusBadge } from "./status-badge";
import { ShareLinkCard } from "./share-link-card";
import { InformPurposeDrawer } from "./inform-purpose-drawer";
import { featureFlags } from "@/lib/feature-flags";
import { DICT } from "@/lib/receive/i18n";
import { RECEIVE_PURPOSE_COPY } from "@/lib/receive/purpose-copy";
import { formatPurposeDateTime } from "@/lib/receive/purpose-format";
import { getInstructions, getStatus } from "@/lib/receive/api";
import { notifyPurposeCodesUpdated } from "@/lib/receive/use-purpose-pending-count";
import { getRecentReceives } from "@/lib/receive/recent";
import type {
  Instructions,
  ReceivePurposeCodeItem,
  ReceiveStatus,
} from "@/lib/receive/types";

export function ReceiveDetail({ ticketId }: { ticketId: string }) {
  const [instructions, setInstructions] = useState<Instructions | null>(null);
  const [status, setStatus] = useState<ReceiveStatus | null>(null);
  const [shareToken, setShareToken] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [purposeDrawerOpen, setPurposeDrawerOpen] = useState(false);
  const [kybRequired, setKybRequired] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [instr, st] = await Promise.all([
        getInstructions(ticketId),
        getStatus(ticketId).catch(() => null),
      ]);
      setInstructions(instr);
      setStatus(st);
    } catch {
      setError("Não foi possível carregar o recebimento.");
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    // Share token isn't returned by instructions/status; recover it from the
    // device's recent list when available (for the shareable link + PDF).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShareToken(getRecentReceives().find((r) => r.ticketId === ticketId)?.shareToken);
    void load();
  }, [ticketId, load]);

  async function refreshStatus() {
    setRefreshingStatus(true);
    try {
      setStatus(await getStatus(ticketId));
    } catch {
      /* keep previous status */
    } finally {
      setRefreshingStatus(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Link
        href="/instrucoes-de-recebimento"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Instruções de recebimento
      </Link>

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-border bg-card p-6 text-center">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button type="button" variant="secondary" className="mt-4" onClick={load}>
            Tentar novamente
          </Button>
        </div>
      ) : instructions ? (
        <>
          {status && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
              <StatusBadge status={status.status} />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={refreshStatus}
                disabled={refreshingStatus}
                className="gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Atualizar
              </Button>
            </div>
          )}

          {kybRequired && (
            <Card>
              <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
                <ShieldAlert
                  className="h-9 w-9 text-[#c77a18]"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    {RECEIVE_PURPOSE_COPY.kyb.title}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {RECEIVE_PURPOSE_COPY.kyb.body}
                  </p>
                </div>
                <Button asChild className="min-h-[44px] gap-2">
                  <Link href="/configuracoes/verificacao">
                    {RECEIVE_PURPOSE_COPY.kyb.action}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {featureFlags.finalidadeRecebimento &&
            !kybRequired &&
            status?.purposeCode?.status === "AWAITING" && (
              <div className="space-y-3 rounded-xl border-2 border-[#b58a00] bg-[#f9f4e6] p-4 text-[#011a0f] sm:p-5 dark:border-[#d79a3a] dark:bg-[#2a210d] dark:text-[#f7f3e8]">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#b58a00] dark:text-[#d79a3a]"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <div className="text-sm font-semibold">
                      {RECEIVE_PURPOSE_COPY.detail.sectionTitle}
                    </div>
                    <p className="text-sm leading-relaxed">
                      {RECEIVE_PURPOSE_COPY.detail.awaitingPrompt}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPurposeDrawerOpen(true)}
                  className="min-h-[44px] w-full rounded-full bg-[#0b3b2e] px-5 text-sm font-medium text-[#f4f2ec] transition-colors hover:bg-[#0b6b4f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto dark:bg-primary dark:text-primary-foreground"
                >
                  {RECEIVE_PURPOSE_COPY.status.awaitingAction}
                </button>
              </div>
            )}

          {featureFlags.finalidadeRecebimento &&
            status?.purposeCode?.status === "INFORMED" && (
              <div className="space-y-1.5 rounded-xl border border-border bg-card p-4 sm:p-5">
                <div className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                  {RECEIVE_PURPOSE_COPY.detail.sectionTitle}
                </div>
                <div className="text-sm text-foreground">
                  {status.purposeCode.code && (
                    <span className="font-mono font-semibold">
                      {status.purposeCode.code}
                    </span>
                  )}
                  {status.purposeCode.description
                    ? ` — ${status.purposeCode.description}`
                    : ""}
                </div>
                {status.purposeCode.informedAt && (
                  <p className="font-mono text-xs text-muted-foreground">
                    {RECEIVE_PURPOSE_COPY.status.informedAtPrefix}{" "}
                    {formatPurposeDateTime(status.purposeCode.informedAt)}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {RECEIVE_PURPOSE_COPY.detail.informedFootnote}
                </p>
              </div>
            )}

          <InstructionsView
            data={instructions}
            dict={DICT.pt}
            pdfHref={shareToken ? `/api/receive/pay/${shareToken}/pdf` : undefined}
          />

          {shareToken && (
            <ShareLinkCard shareToken={shareToken} />
          )}

          {featureFlags.finalidadeRecebimento && status?.purposeCode && (
            <InformPurposeDrawer
              item={
                purposeDrawerOpen
                  ? ({
                      ticketId: status.ticketId,
                      currency: instructions.currency ?? null,
                      usdAmount:
                        instructions.currency === "USD" &&
                        Number.isFinite(Number(instructions.amount))
                          ? Number(instructions.amount)
                          : null,
                      createdAt: new Date().toISOString(),
                      purposeCode: status.purposeCode,
                    } satisfies ReceivePurposeCodeItem)
                  : null
              }
              sequence={{ current: 1, total: 1 }}
              nextPendingItem={null}
              onClose={() => setPurposeDrawerOpen(false)}
              onSelectNext={() => setPurposeDrawerOpen(false)}
              onSubmittedSuccess={async () => {
                notifyPurposeCodesUpdated();
                await refreshStatus();
              }}
              onConflictDetected={async () => {
                notifyPurposeCodesUpdated();
                await refreshStatus();
              }}
              onKybRequired={() => setKybRequired(true)}
            />
          )}
        </>
      ) : null}
    </div>
  );
}
