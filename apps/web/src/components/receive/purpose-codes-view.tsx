"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  Minus,
  ShieldAlert,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ApiError } from "@/lib/client-api";
import { listReceivePurposeCodes } from "@/lib/receive/api";
import { notifyPurposeCodesUpdated } from "@/lib/receive/use-purpose-pending-count";
import { RECEIVE_PURPOSE_COPY } from "@/lib/receive/purpose-copy";
import {
  formatPurposeBand,
  formatPurposeDateTime,
  formatUsdReferenceAmount,
  getShortTicketRef,
} from "@/lib/receive/purpose-format";
import type {
  PurposeCodeQueueStatus,
  ReceivePurposeCodeItem,
  ReceivePurposeCodeListResponse,
} from "@/lib/receive/types";
import { cn } from "@/lib/utils";
import { InformPurposeDrawer } from "./inform-purpose-drawer";

type StatusFilter = "ALL" | PurposeCodeQueueStatus;

const PAGE_LIMIT = 20;
const AWAITING_SNAPSHOT_LIMIT = 100;

export function PurposeCodesView() {
  const copy = RECEIVE_PURPOSE_COPY;

  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [page, setPage] = useState(1);

  const [listData, setListData] =
    useState<ReceivePurposeCodeListResponse | null>(null);
  const [awaitingSnapshot, setAwaitingSnapshot] =
    useState<ReceivePurposeCodeListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [kybRequired, setKybRequired] = useState(false);

  const [activeDrawerItem, setActiveDrawerItem] =
    useState<ReceivePurposeCodeItem | null>(null);
  const [sequenceSnapshot, setSequenceSnapshot] = useState<{
    current: number;
    total: number;
  }>({ current: 1, total: 1 });
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadSnapshot = useCallback(
    async (targetFilter: StatusFilter, targetPage: number) => {
      const statusParam: PurposeCodeQueueStatus | undefined =
        targetFilter === "ALL" ? undefined : targetFilter;

      if (targetFilter === "AWAITING" && targetPage === 1) {
        const awaitingRes = await listReceivePurposeCodes({
          purposeCodeStatus: "AWAITING",
          page: 1,
          limit: PAGE_LIMIT,
        });
        return { listRes: awaitingRes, awaitingRes };
      }

      const [listRes, awaitingRes] = await Promise.all([
        listReceivePurposeCodes({
          purposeCodeStatus: statusParam,
          page: targetPage,
          limit: PAGE_LIMIT,
        }),
        listReceivePurposeCodes({
          purposeCodeStatus: "AWAITING",
          page: 1,
          limit: AWAITING_SNAPSHOT_LIMIT,
        }),
      ]);
      return { listRes, awaitingRes };
    },
    [],
  );

  useEffect(() => {
    let active = true;
    loadSnapshot(filter, page)
      .then(({ listRes, awaitingRes }) => {
        if (!active) return;
        setListData(listRes);
        setAwaitingSnapshot(awaitingRes);
        setError(false);
        setKybRequired(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 403) {
          setKybRequired(true);
        } else {
          setError(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, page, reloadNonce, loadSnapshot]);

  // Pending counter ALWAYS derives from the server's AWAITING snapshot (`pagination.total`).
  const pendingCount = awaitingSnapshot?.pagination.total ?? 0;

  // Sequential queue ordered oldest-first ("Operação X de N") per approved mockup.
  const pendingOldestFirst = useMemo(() => {
    const raw = awaitingSnapshot?.items ?? [];
    return [...raw]
      .filter((item) => item.purposeCode.status === "AWAITING")
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );
  }, [awaitingSnapshot]);

  const nextPendingItem = useMemo(() => {
    if (!activeDrawerItem) return pendingOldestFirst[0] ?? null;
    return (
      pendingOldestFirst.find(
        (item) => item.ticketId !== activeDrawerItem.ticketId,
      ) ?? null
    );
  }, [pendingOldestFirst, activeDrawerItem]);

  function openDrawer(
    item: ReceivePurposeCodeItem,
    overrideSeq?: { current: number; total: number },
  ) {
    if (item.purposeCode.status !== "AWAITING") return;
    if (overrideSeq) {
      setSequenceSnapshot(overrideSeq);
    } else {
      const idx = pendingOldestFirst.findIndex(
        (r) => r.ticketId === item.ticketId,
      );
      const total = Math.max(1, pendingCount || pendingOldestFirst.length);
      setSequenceSnapshot({
        current: idx >= 0 ? idx + 1 : 1,
        total,
      });
    }
    setActiveDrawerItem(item);
  }

  const handleRefreshAfterMutation = useCallback(async () => {
    notifyPurposeCodesUpdated();
    try {
      const { listRes, awaitingRes } = await loadSnapshot(filter, page);
      setListData(listRes);
      setAwaitingSnapshot(awaitingRes);
      setError(false);
      setKybRequired(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setKybRequired(true);
      }
    }
  }, [loadSnapshot, filter, page]);

  const handleFilterChange = (nextFilter: StatusFilter) => {
    if (nextFilter === filter && page === 1) return;
    setLoading(true);
    setError(false);
    setFilter(nextFilter);
    setPage(1);
  };

  const handleRetryLoad = () => {
    setLoading(true);
    setError(false);
    setReloadNonce((n) => n + 1);
  };

  if (kybRequired) {
    return (
      <div className="mx-auto max-w-lg">
        <Card data-testid="purpose-kyb-handoff">
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <ShieldAlert
              className="h-10 w-10 text-[#c77a18]"
              aria-hidden="true"
            />
            <div>
              <h1 className="text-lg font-semibold text-foreground">
                {copy.kyb.title}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {copy.kyb.body}
              </p>
            </div>
            <Button asChild className="min-h-[44px] gap-2">
              <Link href="/configuracoes/verificacao">
                {copy.kyb.action}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const items = listData?.items ?? [];
  const pagination = listData?.pagination;
  const pendingBannerTitle =
    pendingCount === 1
      ? copy.banner.singlePending
      : `${pendingCount} ${copy.banner.multiplePendingSuffix}`;

  const emptyMessage =
    filter === "AWAITING"
      ? copy.page.emptyAwaiting
      : filter === "INFORMED"
        ? copy.page.emptyInformed
        : copy.page.emptyAll;

  function renderStatusCell(item: ReceivePurposeCodeItem) {
    const { status, code, description, informedAt } = item.purposeCode;

    if (status === "NOT_APPLICABLE") {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <Minus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="font-mono">—</span>
          <span>{copy.status.notApplicable}</span>
        </span>
      );
    }

    if (status === "INFORMED") {
      return (
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#12a46b] bg-[#e3efe8] px-3 py-1.5 text-sm font-medium text-[#011a0f] dark:border-[#19b981] dark:bg-[#0d2b20] dark:text-[#eaf7f0]">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[#0b6b4f] dark:text-[#7be0b0]"
              aria-hidden="true"
            />
            <span>
              {copy.status.informedBadge}
              {code ? (
                <>
                  {" "}
                  · <span className="font-mono font-semibold">{code}</span>
                </>
              ) : null}
            </span>
          </span>
          {description && (
            <p className="max-w-md text-xs text-foreground">{description}</p>
          )}
          {informedAt && (
            <p className="font-mono text-xs text-muted-foreground">
              {copy.status.informedAtPrefix} {formatPurposeDateTime(informedAt)}
            </p>
          )}
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => openDrawer(item)}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-[#b58a00] bg-[#f9f4e6] px-3.5 py-2 text-sm font-medium text-[#011a0f] transition-colors hover:bg-[#f2ead4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-[#d79a3a] dark:bg-[#2a210d] dark:text-[#f7f3e8] dark:hover:bg-[#3a2e13]"
      >
        <AlertTriangle
          className="h-4 w-4 shrink-0 text-[#b58a00] dark:text-[#d79a3a]"
          aria-hidden="true"
        />
        <span>{copy.status.awaitingAction}</span>
      </button>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Back breadcrumb */}
      <div>
        <Link
          href="/instrucoes-de-recebimento"
          className="inline-flex min-h-[44px] items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{copy.page.backLabel}</span>
        </Link>
      </div>

      {/* Header */}
      <div>
        <h1 className="font-serif text-2xl font-bold text-foreground sm:text-3xl">
          {copy.page.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {copy.page.subtitle}
        </p>
      </div>

      {/* Screen-reader live region for pending counter updates */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {!loading && !error
          ? pendingCount > 0
            ? pendingBannerTitle
            : copy.banner.zeroPendingLive
          : ""}
      </div>

      {/* Pending banner */}
      {!loading && !error && pendingCount > 0 && (
        <div
          data-testid="purpose-pending-banner"
          className="flex flex-col justify-between gap-4 rounded-2xl border-2 border-[#b58a00] bg-[#f9f4e6] p-4 text-[#011a0f] sm:p-5 md:flex-row md:items-center dark:border-[#d79a3a] dark:bg-[#2a210d] dark:text-[#f7f3e8]"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-[#b58a00] dark:text-[#d79a3a]"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <div className="text-base font-semibold">{pendingBannerTitle}</div>
              <p className="max-w-2xl text-sm leading-relaxed">
                {copy.banner.body}
              </p>
            </div>
          </div>

          {(() => {
            const firstPending = pendingOldestFirst[0];
            if (!firstPending) return null;
            return (
              <button
                type="button"
                onClick={() => openDrawer(firstPending)}
                className="min-h-[44px] w-full shrink-0 rounded-full bg-[#0b3b2e] px-5 text-sm font-medium text-[#f4f2ec] transition-colors hover:bg-[#0b6b4f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:w-auto dark:bg-primary dark:text-primary-foreground"
              >
                {copy.banner.action}
              </button>
            );
          })()}
        </div>
      )}

      {/* Filter pills */}
      <div
        role="group"
        aria-label={copy.filters.groupLabel}
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {(
          [
            { id: "ALL", label: copy.filters.all, count: null },
            {
              id: "AWAITING",
              label: copy.filters.awaiting,
              count: pendingCount > 0 ? pendingCount : null,
            },
            { id: "INFORMED", label: copy.filters.informed, count: null },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => handleFilterChange(tab.id)}
              className={cn(
                "flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-[#0b3b2e] bg-[#0b3b2e] font-semibold text-[#f4f2ec] dark:border-primary dark:bg-primary dark:text-primary-foreground"
                  : "border-border bg-card text-foreground hover:border-[#0b3b2e] dark:hover:border-primary",
              )}
            >
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  data-testid="purpose-pending-count"
                  className={cn(
                    "rounded-full px-2 py-0.5 font-mono text-xs font-semibold",
                    active
                      ? "bg-[#f4f2ec] text-[#0b3b2e] dark:bg-primary-foreground dark:text-primary"
                      : "border border-[#b58a00] bg-[#f9f4e6] text-[#011a0f] dark:border-[#d79a3a] dark:bg-[#2a210d] dark:text-[#f7f3e8]",
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main list area */}
      <section aria-label={copy.page.listRegionLabel}>
        {loading ? (
          <div
            role="status"
            aria-label={copy.page.loadingLabel}
            className="flex justify-center rounded-2xl border border-border bg-card py-14"
          >
            <Spinner size="lg" />
          </div>
        ) : error ? (
          <Card data-testid="purpose-error-card">
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-base font-semibold text-foreground">
                {copy.page.errorTitle}
              </p>
              <p className="text-sm text-muted-foreground">
                {copy.page.errorBody}
              </p>
              <Button
                type="button"
                variant="secondary"
                className="mt-1 min-h-[44px]"
                onClick={handleRetryLoad}
              >
                {copy.page.retryAction}
              </Button>
            </CardContent>
          </Card>
        ) : items.length === 0 ? (
          <div
            data-testid="purpose-empty-state"
            className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground"
          >
            {emptyMessage}
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-hidden rounded-2xl border border-border bg-card md:block">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-border bg-muted/70 font-mono text-xs uppercase text-muted-foreground">
                      <th className="px-5 py-3.5">{copy.table.dateRef}</th>
                      <th className="px-4 py-3.5">{copy.table.currency}</th>
                      <th className="px-4 py-3.5">{copy.table.amount}</th>
                      <th className="px-4 py-3.5">{copy.table.purpose}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-sm">
                    {items.map((item) => {
                      const bandLabel = formatPurposeBand(item.purposeCode.band);
                      return (
                        <tr
                          key={item.ticketId}
                          className="transition-colors hover:bg-muted/40"
                        >
                          <td className="px-5 py-4 align-top">
                            <div className="text-sm font-medium text-foreground">
                              {formatPurposeDateTime(item.createdAt)}
                            </div>
                            <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                              {getShortTicketRef(item.ticketId)}
                            </div>
                          </td>
                          <td className="px-4 py-4 align-top font-mono text-sm text-foreground">
                            {item.currency ?? "—"}
                          </td>
                          <td className="px-4 py-4 align-top">
                            <div className="font-mono text-sm font-semibold text-foreground">
                              {formatUsdReferenceAmount(item.usdAmount)}
                            </div>
                            {bandLabel && (
                              <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                                {copy.table.bandPrefix} {bandLabel}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-4 align-top">
                            {renderStatusCell(item)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {items.map((item) => {
                const bandLabel = formatPurposeBand(item.purposeCode.band);
                const status = item.purposeCode.status;
                const isAwaiting = status === "AWAITING";
                return (
                  <div
                    key={item.ticketId}
                    className="space-y-3 rounded-2xl border border-border bg-card p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-semibold text-foreground">
                          {item.currency ?? "—"} ·{" "}
                          <span className="text-muted-foreground">
                            {getShortTicketRef(item.ticketId)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {formatPurposeDateTime(item.createdAt)}
                        </div>
                      </div>

                      {isAwaiting ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#b58a00] bg-[#f9f4e6] px-2.5 py-1 font-mono text-xs font-medium text-[#011a0f] dark:border-[#d79a3a] dark:bg-[#2a210d] dark:text-[#f7f3e8]">
                          <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0 text-[#b58a00] dark:text-[#d79a3a]"
                            aria-hidden="true"
                          />
                          <span>{copy.status.awaitingBadge}</span>
                        </span>
                      ) : status === "INFORMED" ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#12a46b] bg-[#e3efe8] px-2.5 py-1 font-mono text-xs font-medium text-[#011a0f] dark:border-[#19b981] dark:bg-[#0d2b20] dark:text-[#eaf7f0]">
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0 text-[#0b6b4f] dark:text-[#7be0b0]"
                            aria-hidden="true"
                          />
                          <span>{copy.status.informedBadge}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{copy.status.notApplicable}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono text-base font-semibold text-foreground">
                        {formatUsdReferenceAmount(item.usdAmount)}
                      </span>
                      {bandLabel && (
                        <span className="font-mono text-xs text-muted-foreground">
                          {copy.table.bandPrefix} {bandLabel}
                        </span>
                      )}
                    </div>

                    {isAwaiting && (
                      <button
                        type="button"
                        onClick={() => openDrawer(item)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#b58a00] bg-[#f9f4e6] px-3.5 py-2 text-sm font-medium text-[#011a0f] transition-colors hover:bg-[#f2ead4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-[#d79a3a] dark:bg-[#2a210d] dark:text-[#f7f3e8]"
                      >
                        <AlertTriangle
                          className="h-4 w-4 shrink-0 text-[#b58a00] dark:text-[#d79a3a]"
                          aria-hidden="true"
                        />
                        <span>{copy.status.awaitingAction}</span>
                      </button>
                    )}

                    {status === "INFORMED" && (
                      <div className="space-y-1 rounded-xl border border-border bg-muted/40 p-3 text-xs">
                        {item.purposeCode.code && (
                          <p className="font-medium text-foreground">
                            <span className="font-mono font-semibold">
                              {item.purposeCode.code}
                            </span>
                            {item.purposeCode.description
                              ? ` — ${item.purposeCode.description}`
                              : ""}
                          </p>
                        )}
                        {item.purposeCode.informedAt && (
                          <p className="font-mono text-muted-foreground">
                            {copy.status.informedAtPrefix}{" "}
                            {formatPurposeDateTime(item.purposeCode.informedAt)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            {pagination && pagination.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                  className="min-h-[44px] rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {copy.table.paginationPrev}
                </button>
                <span className="font-mono text-xs text-muted-foreground">
                  {copy.table.paginationPage} {pagination.page}{" "}
                  {copy.table.paginationOf} {pagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.min(pagination.totalPages, p + 1));
                  }}
                  className="min-h-[44px] rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {copy.table.paginationNext}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <InformPurposeDrawer
        item={activeDrawerItem}
        sequence={sequenceSnapshot}
        nextPendingItem={nextPendingItem}
        onClose={() => setActiveDrawerItem(null)}
        onSelectNext={(next) =>
          openDrawer(next, {
            current: Math.min(sequenceSnapshot.current + 1, sequenceSnapshot.total),
            total: sequenceSnapshot.total,
          })
        }
        onSubmittedSuccess={handleRefreshAfterMutation}
        onConflictDetected={handleRefreshAfterMutation}
        onKybRequired={() => setKybRequired(true)}
      />
    </div>
  );
}
