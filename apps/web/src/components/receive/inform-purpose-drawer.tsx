"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/client-api";
import {
  getPurposeCodeCatalog,
  informReceivePurposeCode,
} from "@/lib/receive/api";
import { RECEIVE_PURPOSE_COPY } from "@/lib/receive/purpose-copy";
import {
  formatPurposeBand,
  formatPurposeDateTime,
  formatUsdReferenceAmount,
  generateIdempotencyKey,
  getShortTicketRef,
  pickLocalizedCatalogText,
} from "@/lib/receive/purpose-format";
import type {
  PurposeCodeCatalogItem,
  ReceivePurposeCodeItem,
} from "@/lib/receive/types";
import { PurposeCodeSelector } from "./purpose-code-selector";

type CatalogState = "loading" | "ready" | "error";
type SubmitOutcome =
  | "idle"
  | "submitting"
  | "success"
  | "invalid_code"
  | "not_found"
  | "conflict"
  | "unavailable";

export interface InformPurposeDrawerProps {
  item: ReceivePurposeCodeItem | null;
  sequence: { current: number; total: number };
  nextPendingItem: ReceivePurposeCodeItem | null;
  onClose: () => void;
  onSelectNext: (nextItem: ReceivePurposeCodeItem) => void;
  onSubmittedSuccess: () => Promise<void>;
  onConflictDetected: () => Promise<void>;
  onKybRequired: () => void;
}

/**
 * Right-hand drawer (desktop) / full-screen sheet (mobile) for submitting a
 * BCB purpose code to Avenia via `PATCH /v1/receive/:ticketId/purpose-code`.
 *
 * - Focus trap inside dialog + Esc closes + returns focus to trigger element.
 * - Generates one UUID v4 `Idempotency-Key` per submission attempt and reuses
 *   the exact same key on retry of the same `(ticketId, purposeCode)` attempt;
 *   selecting a different code generates a fresh key.
 * - Never logs the purpose code or sends it to analytics.
 */
export function InformPurposeDrawer({
  item,
  sequence,
  nextPendingItem,
  onClose,
  onSelectNext,
  onSubmittedSuccess,
  onConflictDetected,
  onKybRequired,
}: InformPurposeDrawerProps) {
  const copy = RECEIVE_PURPOSE_COPY;
  const uid = useId();
  const titleId = `${uid}-title`;
  const fieldLabelId = `${uid}-field-label`;
  const invalidErrorId = `${uid}-invalid-error`;
  const disabledHintId = `${uid}-disabled-hint`;

  const [catalogState, setCatalogState] = useState<CatalogState>("loading");
  const [catalogItems, setCatalogItems] = useState<PurposeCodeCatalogItem[]>([]);
  const [catalogNonce, setCatalogNonce] = useState(0);

  const [chosenCode, setChosenCode] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [confirmedIrreversible, setConfirmedIrreversible] = useState(false);
  const [submitOutcome, setSubmitOutcome] = useState<SubmitOutcome>("idle");

  const drawerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);
  const inFlightRef = useRef(false);

  const ticketId = item?.ticketId ?? null;
  const band = item?.purposeCode.band ?? null;

  // Capture trigger element when drawer opens and restore focus on close.
  useEffect(() => {
    if (!ticketId) return;
    if (document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }
    return () => {
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && typeof prev.focus === "function") {
        window.setTimeout(() => prev.focus(), 0);
      }
    };
  }, [ticketId]);

  // Reset form state whenever the active ticket changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChosenCode(null);
    setSubmittedCode(null);
    setConfirmedIrreversible(false);
    setSubmitOutcome("idle");
    idemRef.current = null;
  }, [ticketId]);

  // Load Avenia's official catalog for the item's API-provided band.
  useEffect(() => {
    if (!ticketId) return;
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCatalogState("loading");
    getPurposeCodeCatalog(band)
      .then((res) => {
        if (!active) return;
        setCatalogItems(Array.isArray(res.purposeCodes) ? res.purposeCodes : []);
        setCatalogState("ready");
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 403) {
          onKybRequired();
          onClose();
          return;
        }
        setCatalogState("error");
      });
    return () => {
      active = false;
    };
  }, [ticketId, band, catalogNonce, onKybRequired, onClose]);

  // Focus trap + Escape to close.
  useEffect(() => {
    if (!ticketId) return;
    const container = drawerRef.current;
    if (!container) return;

    const initialFocusable = container.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    const firstInitial = initialFocusable.item(0);
    if (firstInitial && !container.contains(document.activeElement)) {
      firstInitial.focus();
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && container) {
        const focusables = container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        const first = focusables.item(0);
        const last = focusables.item(focusables.length - 1);
        if (!first || !last) return;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [ticketId, onClose]);

  const chosenItem = useMemo(
    () => catalogItems.find((entry) => entry.code === chosenCode) ?? null,
    [catalogItems, chosenCode],
  );

  const getIdempotencyKeyForAttempt = useCallback(
    (targetTicketId: string, code: string): string => {
      const sig = `${targetTicketId}|${code}`;
      if (idemRef.current?.sig === sig) {
        return idemRef.current.key;
      }
      const key = generateIdempotencyKey();
      idemRef.current = { sig, key };
      return key;
    },
    [],
  );

  const submitAttempt = useCallback(async () => {
    if (!item || !chosenCode || inFlightRef.current) return;
    inFlightRef.current = true;
    const key = getIdempotencyKeyForAttempt(item.ticketId, chosenCode);
    setSubmitOutcome("submitting");
    try {
      await informReceivePurposeCode(
        item.ticketId,
        { purposeCode: chosenCode },
        key,
      );
      idemRef.current = null;
      setSubmittedCode(chosenCode);
      setSubmitOutcome("success");
      await onSubmittedSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403) {
          onKybRequired();
          onClose();
          return;
        }
        if (err.status === 400) {
          setSubmitOutcome("invalid_code");
          return;
        }
        if (err.status === 404) {
          setSubmitOutcome("not_found");
          return;
        }
        if (err.status === 409) {
          setSubmitOutcome("conflict");
          await onConflictDetected();
          return;
        }
      }
      setSubmitOutcome("unavailable");
    } finally {
      inFlightRef.current = false;
    }
  }, [
    item,
    chosenCode,
    getIdempotencyKeyForAttempt,
    onSubmittedSuccess,
    onConflictDetected,
    onKybRequired,
    onClose,
  ]);

  if (!item) return null;

  const isSubmitting = submitOutcome === "submitting";
  const isFormView =
    submitOutcome === "idle" ||
    submitOutcome === "submitting" ||
    submitOutcome === "invalid_code";
  const canSubmit = Boolean(
    chosenCode &&
      confirmedIrreversible &&
      catalogState === "ready" &&
      !isSubmitting,
  );

  const bandLabel = formatPurposeBand(item.purposeCode.band);
  const formattedDate = formatPurposeDateTime(item.createdAt);
  const formattedAmount = formatUsdReferenceAmount(item.usdAmount);
  const shortRef = getShortTicketRef(item.ticketId);
  const showHeaderSequence = submitOutcome !== "success" && sequence.total > 1;
  const nextOperationNumber = Math.min(sequence.current + 1, sequence.total);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#011a0f]/55 md:items-stretch md:justify-end">
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-[100dvh] w-full flex-col justify-between overflow-hidden bg-background shadow-2xl md:h-full md:max-w-lg md:border-l md:border-border"
      >
        {/* Fixed header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border bg-card px-5 py-4">
          <div className="flex items-start gap-2.5">
            <button
              type="button"
              onClick={onClose}
              aria-label={copy.drawer.backAriaLabel}
              className="-ml-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <div>
              {showHeaderSequence && (
                <div className="mb-0.5 font-mono text-xs font-semibold text-success">
                  {copy.drawer.sequencePrefix} {sequence.current}{" "}
                  {copy.drawer.sequenceOf} {sequence.total}
                </div>
              )}
              <h2
                id={titleId}
                className="font-serif text-2xl font-bold text-foreground"
              >
                {copy.drawer.title}
              </h2>
              <div className="mt-1 font-mono text-xs text-muted-foreground">
                {formattedAmount}
                {item.currency ? ` (${item.currency})` : ""} · {formattedDate} ·{" "}
                {shortRef}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={copy.drawer.closeAriaLabel}
            className="hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <p className="text-sm leading-relaxed text-foreground">
            {copy.drawer.intro}
          </p>

          {/* Live feedback region for submission outcomes */}
          <div aria-live="polite" aria-atomic="true">
            {submitOutcome === "success" && (
              <div className="space-y-3 rounded-2xl border border-[#12a46b] bg-[#e3efe8] p-5 text-[#011a0f] dark:border-[#19b981] dark:bg-[#0d2b20] dark:text-[#eaf7f0]">
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#0b6b4f] dark:text-[#7be0b0]"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <div className="text-base font-semibold">
                      {copy.outcomes.successTitle}
                    </div>
                    <p className="text-sm leading-relaxed">
                      {copy.outcomes.successBodyPrefix}{" "}
                      <span className="font-mono font-semibold">
                        {submittedCode ?? chosenCode}
                      </span>{" "}
                      {copy.outcomes.successBodySuffix}
                    </p>
                  </div>
                </div>

                {nextPendingItem ? (
                  <button
                    type="button"
                    onClick={() => onSelectNext(nextPendingItem)}
                    className="min-h-[48px] w-full rounded-full bg-[#0b3b2e] px-4 text-sm font-medium text-[#f4f2ec] transition-colors hover:bg-[#0b6b4f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-primary dark:text-primary-foreground"
                  >
                    {sequence.total > 1
                      ? `${copy.outcomes.nextAction} (${nextOperationNumber} ${copy.drawer.sequenceOf} ${sequence.total})`
                      : copy.outcomes.nextAction}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[48px] w-full rounded-full bg-[#0b3b2e] px-4 text-sm font-medium text-[#f4f2ec] transition-colors hover:bg-[#0b6b4f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-primary dark:text-primary-foreground"
                  >
                    {copy.outcomes.finishAction}
                  </button>
                )}
              </div>
            )}

            {submitOutcome === "invalid_code" && (
              <div
                id={invalidErrorId}
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[#c2412d] bg-[#fbeae7] p-4 text-sm text-[#011a0f] dark:border-[#e07a7a] dark:bg-[#2f1515] dark:text-[#fceeee]"
              >
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#c2412d] dark:text-[#e07a7a]"
                  aria-hidden="true"
                />
                <span>{copy.outcomes.invalidCode}</span>
              </div>
            )}

            {submitOutcome === "not_found" && (
              <div
                role="alert"
                className="space-y-3 rounded-2xl border border-[#c2412d] bg-[#fbeae7] p-5 text-[#011a0f] dark:border-[#e07a7a] dark:bg-[#2f1515] dark:text-[#fceeee]"
              >
                <div className="flex items-start gap-2.5 text-sm">
                  <AlertCircle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#c2412d] dark:text-[#e07a7a]"
                    aria-hidden="true"
                  />
                  <span className="font-medium">{copy.outcomes.notFound}</span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[44px] items-center text-sm font-medium underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {copy.outcomes.backToList}
                </button>
              </div>
            )}

            {submitOutcome === "conflict" && (
              <div
                role="alert"
                className="space-y-3 rounded-2xl border-2 border-[#b58a00] bg-[#f9f4e6] p-5 text-[#011a0f] dark:border-[#d79a3a] dark:bg-[#2a210d] dark:text-[#f7f3e8]"
              >
                <div className="flex items-start gap-2.5 text-sm">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#b58a00] dark:text-[#d79a3a]"
                    aria-hidden="true"
                  />
                  <span className="leading-relaxed">
                    {copy.outcomes.conflict}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await onConflictDetected();
                    onClose();
                  }}
                  className="min-h-[44px] rounded-full bg-[#0b3b2e] px-4 text-sm font-medium text-[#f4f2ec] transition-colors hover:bg-[#0b6b4f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-primary dark:text-primary-foreground"
                >
                  {copy.outcomes.refreshList}
                </button>
              </div>
            )}

            {submitOutcome === "unavailable" && (
              <div
                role="alert"
                className="space-y-3 rounded-xl border border-[#c2412d] bg-[#fbeae7] p-4 text-[#011a0f] dark:border-[#e07a7a] dark:bg-[#2f1515] dark:text-[#fceeee]"
              >
                <div className="flex items-start gap-2.5 text-sm">
                  <AlertCircle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#c2412d] dark:text-[#e07a7a]"
                    aria-hidden="true"
                  />
                  <span>{copy.outcomes.unavailable}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void submitAttempt()}
                    className="min-h-[44px] rounded-full bg-[#0b3b2e] px-4 text-sm font-medium text-[#f4f2ec] transition-colors hover:bg-[#0b6b4f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-primary dark:text-primary-foreground"
                  >
                    {copy.outcomes.retrySubmit}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubmitOutcome("idle")}
                    className="min-h-[44px] rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {copy.outcomes.editSelection}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Main form */}
          {isFormView && (
            <>
              {/* Operation summary card */}
              <div className="space-y-2.5 rounded-2xl border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2 font-mono text-xs text-muted-foreground">
                  <span>{formattedDate}</span>
                  <span>{shortRef}</span>
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-mono text-xl font-semibold text-foreground">
                    {formattedAmount}
                  </span>
                  {item.currency && (
                    <span className="font-mono text-sm text-muted-foreground">
                      {item.currency}
                    </span>
                  )}
                </div>

                {bandLabel && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="inline-flex items-center rounded-full border border-border bg-muted px-3 py-1 font-mono text-xs text-foreground">
                      {copy.table.bandPrefix} {bandLabel}
                    </span>
                  </div>
                )}
              </div>

              {/* Purpose field */}
              <div className="space-y-2">
                <span
                  id={fieldLabelId}
                  className="block text-sm font-semibold text-foreground"
                >
                  {copy.drawer.fieldLabel}
                </span>

                {catalogState === "loading" && (
                  <div
                    role="status"
                    aria-busy="true"
                    aria-label={copy.drawer.catalogLoadingLabel}
                    className="space-y-3 rounded-xl border border-border bg-card p-4"
                  >
                    <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
                    <div className="space-y-2">
                      <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
                      <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
                      <div className="h-10 w-5/6 animate-pulse rounded-lg bg-muted" />
                    </div>
                  </div>
                )}

                {catalogState === "error" && (
                  <div
                    role="alert"
                    className="space-y-3 rounded-xl border border-[#c2412d] bg-[#fbeae7] p-4 text-[#011a0f] dark:border-[#e07a7a] dark:bg-[#2f1515] dark:text-[#fceeee]"
                  >
                    <div className="flex items-start gap-2.5 text-sm">
                      <AlertCircle
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#c2412d] dark:text-[#e07a7a]"
                        aria-hidden="true"
                      />
                      <span>{copy.drawer.catalogError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCatalogNonce((n) => n + 1)}
                      className="min-h-[44px] rounded-full bg-[#0b3b2e] px-4 text-sm font-medium text-[#f4f2ec] transition-colors hover:bg-[#0b6b4f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-primary dark:text-primary-foreground"
                    >
                      {copy.drawer.catalogRetry}
                    </button>
                  </div>
                )}

                {catalogState === "ready" && (
                  <PurposeCodeSelector
                    items={catalogItems}
                    band={item.purposeCode.band}
                    selectedCode={chosenCode}
                    disabled={isSubmitting}
                    invalid={submitOutcome === "invalid_code"}
                    describedBy={
                      submitOutcome === "invalid_code"
                        ? invalidErrorId
                        : undefined
                    }
                    labelId={fieldLabelId}
                    onSelect={(code) => {
                      setChosenCode(code);
                      if (submitOutcome === "invalid_code") {
                        setSubmitOutcome("idle");
                      }
                    }}
                  />
                )}

                <p className="pt-1 text-sm leading-relaxed text-muted-foreground">
                  {copy.drawer.accountantHint}
                </p>
              </div>

              {/* Preview + irreversibility warning + checkbox (hidden on catalog error) */}
              {catalogState !== "error" && (
                <>
                  {chosenItem && (
                    <div className="rounded-xl border border-[#12a46b] bg-card p-3.5 text-sm text-foreground dark:border-primary">
                      {copy.drawer.selectedPreviewPrefix}{" "}
                      <span className="font-mono font-semibold">
                        {chosenItem.code}
                      </span>{" "}
                      — {pickLocalizedCatalogText(chosenItem.description, "pt")}
                    </div>
                  )}

                  <div className="flex items-start gap-3 rounded-xl border-2 border-[#b58a00] bg-[#f9f4e6] p-4 text-[#011a0f] dark:border-[#d79a3a] dark:bg-[#2a210d] dark:text-[#f7f3e8]">
                    <AlertTriangle
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#b58a00] dark:text-[#d79a3a]"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <div className="text-sm font-semibold">
                        {copy.drawer.irreversibleTitle}
                      </div>
                      <p className="text-sm leading-relaxed">
                        {copy.drawer.irreversibleBody}
                      </p>
                    </div>
                  </div>

                  <label className="flex min-h-[44px] cursor-pointer select-none items-center gap-3 text-sm text-foreground">
                    <input
                      type="checkbox"
                      disabled={isSubmitting}
                      checked={confirmedIrreversible}
                      onChange={(e) =>
                        setConfirmedIrreversible(e.target.checked)
                      }
                      className="h-5 w-5 shrink-0 rounded accent-[#0b3b2e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:accent-primary"
                    />
                    <span>{copy.drawer.irreversibleCheckbox}</span>
                  </label>
                </>
              )}

              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.drawer.footerDisclaimer}
              </p>
            </>
          )}
        </div>

        {/* Fixed footer actions */}
        {isFormView && (
          <div className="shrink-0 space-y-2.5 border-t border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
            <div className="flex flex-col items-center gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={!canSubmit}
                aria-describedby={!canSubmit ? disabledHintId : undefined}
                onClick={() => void submitAttempt()}
                className="min-h-[48px] w-full rounded-full bg-[#0b3b2e] px-5 text-sm font-medium text-[#f4f2ec] transition-colors hover:bg-[#0b6b4f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground sm:flex-1 dark:bg-primary dark:text-primary-foreground dark:disabled:bg-muted dark:disabled:text-muted-foreground"
              >
                {isSubmitting
                  ? copy.drawer.submittingAction
                  : copy.drawer.submitAction}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="min-h-[48px] w-full rounded-full border border-border px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:w-auto"
              >
                {copy.drawer.cancelAction}
              </button>
            </div>

            {!canSubmit && !isSubmitting && catalogState === "ready" && (
              <p
                id={disabledHintId}
                className="text-center text-xs text-muted-foreground sm:text-left"
              >
                {copy.drawer.disabledHint}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
