"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { RECEIVE_PURPOSE_COPY } from "@/lib/receive/purpose-copy";
import {
  groupPurposeCatalog,
  matchesCatalogQuery,
  pickLocalizedCatalogText,
  type CatalogLang,
  type PurposeCodeGroup,
} from "@/lib/receive/purpose-format";
import type { PurposeCodeCatalogItem } from "@/lib/receive/types";
import { cn } from "@/lib/utils";

const LANG_OPTIONS: Array<{ value: CatalogLang; label: string }> = [
  { value: "pt", label: "PT" },
  { value: "en", label: "EN" },
  { value: "es", label: "ES" },
];

export interface PurposeCodeSelectorProps {
  /** Official Avenia catalog entries returned by GET /v1/purpose-codes. */
  items: PurposeCodeCatalogItem[];
  /** ACAM band returned by the API (never computed on the frontend). */
  band: string | null;
  selectedCode: string | null;
  onSelect: (code: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  labelId?: string;
}

type FlatOption =
  | { kind: "code"; id: string; item: PurposeCodeCatalogItem; groupLabel: string }
  | { kind: "category"; id: string; group: PurposeCodeGroup };

/**
 * Accessible combobox/listbox selector for Avenia BCB purpose codes.
 *
 * - Populated exclusively from Avenia's catalog (`items`); never hardcodes codes.
 * - For `UP_TO_50K`: shows grouped flat list + instant search.
 * - For `ABOVE_50K` (or unknown band): category drill-down (`categoria -> código`) + instant search.
 * - Desktop: dropdown popover; mobile (< sm): full-screen dialog with focus trap.
 * - Keyboard: ArrowUp, ArrowDown, Home, End, Enter, Escape (restores focus to trigger).
 */
export function PurposeCodeSelector({
  items,
  band,
  selectedCode,
  onSelect,
  disabled = false,
  invalid = false,
  describedBy,
  labelId,
}: PurposeCodeSelectorProps) {
  const copy = RECEIVE_PURPOSE_COPY.selector;
  const uid = useId();
  const listboxId = `${uid}-listbox`;
  const sheetTitleId = `${uid}-sheet-title`;

  const [isOpen, setIsOpen] = useState(false);
  const [lang, setLang] = useState<CatalogLang>("pt");
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const isUpTo50k = band === "UP_TO_50K";

  const groups = useMemo(
    () => groupPurposeCatalog(items, lang),
    [items, lang],
  );

  const selectedItem = useMemo(
    () => items.find((item) => item.code === selectedCode) ?? null,
    [items, selectedCode],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeCategoryId) ?? null,
    [groups, activeCategoryId],
  );

  const searchMatches = useMemo(() => {
    if (!normalizedQuery) return [];
    const results: Array<{ item: PurposeCodeCatalogItem; groupLabel: string }> = [];
    for (const group of groups) {
      for (const item of group.items) {
        if (matchesCatalogQuery(item, normalizedQuery)) {
          results.push({ item, groupLabel: group.label });
        }
      }
    }
    return results;
  }, [groups, normalizedQuery]);

  // Flatten the currently visible interactive options in exact visual order so
  // ArrowDown/ArrowUp/Home/End/Enter and aria-activedescendant stay 1:1 aligned.
  const visibleOptions = useMemo<FlatOption[]>(() => {
    if (normalizedQuery) {
      return searchMatches.map(({ item, groupLabel }, idx) => ({
        kind: "code",
        id: `${listboxId}-opt-${idx}`,
        item,
        groupLabel,
      }));
    }
    if (isUpTo50k) {
      const out: FlatOption[] = [];
      for (const group of groups) {
        for (const item of group.items) {
          out.push({
            kind: "code",
            id: `${listboxId}-opt-${out.length}`,
            item,
            groupLabel: group.label,
          });
        }
      }
      return out;
    }
    if (activeGroup) {
      return activeGroup.items.map((item, idx) => ({
        kind: "code",
        id: `${listboxId}-opt-${idx}`,
        item,
        groupLabel: activeGroup.label,
      }));
    }
    return groups.map((group, idx) => ({
      kind: "category",
      id: `${listboxId}-opt-${idx}`,
      group,
    }));
  }, [normalizedQuery, searchMatches, isUpTo50k, groups, activeGroup, listboxId]);

  const safeHighlightIndex =
    visibleOptions.length === 0
      ? -1
      : Math.min(highlightedIndex, visibleOptions.length - 1);

  const activeOptionId =
    isOpen && safeHighlightIndex >= 0
      ? visibleOptions[safeHighlightIndex]?.id
      : undefined;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHighlightedIndex(0);
  }, [normalizedQuery, activeCategoryId, isOpen, band, lang]);

  useEffect(() => {
    if (disabled && isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsOpen(false);
    }
  }, [disabled, isOpen]);

  // Focus search input when opening the picker.
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Close on outside click (desktop popover).
  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        panelRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
      setActiveCategoryId(null);
      setSearchQuery("");
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen]);

  function closeSelector(restoreFocus = true) {
    setIsOpen(false);
    setActiveCategoryId(null);
    setSearchQuery("");
    if (restoreFocus) {
      window.setTimeout(() => {
        triggerRef.current?.focus();
      }, 0);
    }
  }

  function commitSelection(code: string) {
    onSelect(code);
    closeSelector(true);
  }

  function handleOptionNavigationKey(e: React.KeyboardEvent): boolean {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeSelector(true);
      return true;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (visibleOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % visibleOptions.length);
      }
      return true;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (visibleOptions.length > 0) {
        setHighlightedIndex(
          (prev) => (prev - 1 + visibleOptions.length) % visibleOptions.length,
        );
      }
      return true;
    }

    if (e.key === "Home") {
      if (visibleOptions.length > 0 && e.target !== searchInputRef.current) {
        e.preventDefault();
        setHighlightedIndex(0);
        return true;
      }
      if (visibleOptions.length > 0 && e.target === searchInputRef.current && !searchQuery) {
        e.preventDefault();
        setHighlightedIndex(0);
        return true;
      }
      return false;
    }

    if (e.key === "End") {
      if (visibleOptions.length > 0 && e.target !== searchInputRef.current) {
        e.preventDefault();
        setHighlightedIndex(visibleOptions.length - 1);
        return true;
      }
      if (visibleOptions.length > 0 && e.target === searchInputRef.current && !searchQuery) {
        e.preventDefault();
        setHighlightedIndex(visibleOptions.length - 1);
        return true;
      }
      return false;
    }

    if (e.key === "Enter") {
      const option =
        safeHighlightIndex >= 0 ? visibleOptions[safeHighlightIndex] : undefined;
      if (!option) return false;
      e.preventDefault();
      if (option.kind === "code") {
        commitSelection(option.item.code);
      } else {
        setActiveCategoryId(option.group.id);
      }
      return true;
    }

    return false;
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }
    handleOptionNavigationKey(e);
  }

  function handlePanelKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Tab" && panelRef.current) {
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      const first = focusables.item(0);
      const last = focusables.item(focusables.length - 1);
      if (first && last) {
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
          return;
        }
        if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
          return;
        }
      }
    }
    handleOptionNavigationKey(e);
  }

  // Live announcement for search/filter counts.
  const liveMessage = useMemo(() => {
    if (!isOpen) return "";
    if (normalizedQuery) {
      if (visibleOptions.length === 0) return copy.noResults;
      if (visibleOptions.length === 1) return copy.singleResultLive;
      return `${visibleOptions.length} ${copy.multipleResultsLiveSuffix}`;
    }
    if (!isUpTo50k && !activeGroup) {
      return `${groups.length} ${copy.categoriesLiveSuffix}`;
    }
    if (visibleOptions.length === 0) return copy.emptyCatalog;
    if (visibleOptions.length === 1) return copy.singleResultLive;
    return `${visibleOptions.length} ${copy.multipleResultsLiveSuffix}`;
  }, [isOpen, normalizedQuery, visibleOptions.length, isUpTo50k, activeGroup, groups.length, copy]);

  // Flat index lookup for grouped UP_TO_50K view.
  const optionIndexByCode = useMemo(() => {
    const map = new Map<string, { idx: number; id: string }>();
    visibleOptions.forEach((opt, idx) => {
      if (opt.kind === "code") {
        map.set(opt.item.code, { idx, id: opt.id });
      }
    });
    return map;
  }, [visibleOptions]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        aria-invalid={invalid ? "true" : undefined}
        aria-describedby={describedBy}
        aria-labelledby={labelId}
        onClick={() => {
          if (disabled) return;
          if (isOpen) {
            closeSelector(false);
          } else {
            setIsOpen(true);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
          invalid
            ? "border-[#c2412d] dark:border-[#e07a7a]"
            : "border-border hover:border-[#0b3b2e] dark:hover:border-primary",
        )}
      >
        <span
          className={cn(
            "text-sm leading-snug",
            selectedItem
              ? "font-medium text-foreground"
              : "text-muted-foreground",
          )}
        >
          {selectedItem ? (
            <>
              <span className="font-mono font-semibold">{selectedItem.code}</span>{" "}
              — {pickLocalizedCatalogText(selectedItem.description, lang)}
            </>
          ) : (
            copy.placeholder
          )}
        </span>
        <ChevronRight
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            isOpen && "rotate-90",
          )}
          aria-hidden="true"
        />
      </button>

      {isOpen && !disabled && (
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby={sheetTitleId}
          onKeyDown={handlePanelKeyDown}
          className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-background sm:static sm:inset-auto sm:z-30 sm:mt-2 sm:max-h-80 sm:rounded-xl sm:border sm:border-border sm:bg-card sm:shadow-xl"
        >
          {/* Mobile sheet header */}
          <div className="flex shrink-0 items-center justify-between border-b border-border bg-card px-4 py-3 sm:hidden">
            <span
              id={sheetTitleId}
              className="text-base font-semibold text-foreground"
            >
              {RECEIVE_PURPOSE_COPY.drawer.title}
            </span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">
                {copy.providerTag}
              </span>
              <button
                type="button"
                onClick={() => closeSelector(true)}
                aria-label={copy.closeAriaLabel}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Sticky selector controls: PT/EN/ES switcher + search */}
          <div className="shrink-0 space-y-3 border-b border-border bg-muted/60 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label={copy.languageGroupLabel}
                className="inline-flex rounded-lg border border-border bg-card p-0.5"
              >
                {LANG_OPTIONS.map((opt) => {
                  const active = lang === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setLang(opt.value)}
                      className={cn(
                        "min-h-[44px] min-w-[44px] rounded-md px-3 font-mono text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-[36px]",
                        active
                          ? "bg-[#0b3b2e] text-[#f4f2ec] dark:bg-primary dark:text-primary-foreground"
                          : "text-foreground hover:bg-muted",
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <span className="hidden font-mono text-xs text-muted-foreground sm:inline">
                {copy.providerTag}
              </span>
            </div>

            <div className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 focus-within:border-[#0b3b2e] focus-within:ring-2 focus-within:ring-ring/30 dark:focus-within:border-primary">
              <Search
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded="true"
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                aria-label={copy.searchAriaLabel}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={copy.searchPlaceholder}
                className="w-full bg-transparent py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label={copy.clearSearchAriaLabel}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-[36px] sm:min-w-[36px]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <p className="sr-only" aria-live="polite" aria-atomic="true">
              {liveMessage}
            </p>
          </div>

          {/* Scrollable listbox */}
          <div
            id={listboxId}
            role="listbox"
            aria-label={copy.listboxLabel}
            className="flex-1 overflow-y-auto bg-card"
          >
            {items.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                {copy.emptyCatalog}
              </div>
            ) : normalizedQuery ? (
              searchMatches.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  {copy.noResults}
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {visibleOptions.map((opt, idx) => {
                    if (opt.kind !== "code") return null;
                    const isSelected = selectedCode === opt.item.code;
                    const isHighlighted = safeHighlightIndex === idx;
                    return (
                      <button
                        key={opt.id}
                        id={opt.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        onClick={() => commitSelection(opt.item.code)}
                        className={cn(
                          "flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          isHighlighted ? "bg-muted" : "hover:bg-muted/60",
                        )}
                      >
                        <div className="space-y-0.5">
                          <div className="text-sm text-foreground">
                            <span className="font-mono font-semibold">
                              {opt.item.code}
                            </span>{" "}
                            — {pickLocalizedCatalogText(opt.item.description, lang)}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {opt.groupLabel}
                          </div>
                        </div>
                        {isSelected && (
                          <Check
                            className="h-4 w-4 shrink-0 text-success"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )
            ) : isUpTo50k ? (
              <div>
                {groups.map((group) => (
                  <div key={group.id}>
                    <div className="border-y border-border bg-muted/70 px-4 py-2 font-mono text-xs font-semibold text-muted-foreground">
                      {group.label}
                    </div>
                    <div className="divide-y divide-border">
                      {group.items.map((item) => {
                        const meta = optionIndexByCode.get(item.code);
                        const idx = meta?.idx ?? -1;
                        const optId = meta?.id ?? `${listboxId}-${item.code}`;
                        const isSelected = selectedCode === item.code;
                        const isHighlighted = safeHighlightIndex === idx;
                        return (
                          <button
                            key={item.code}
                            id={optId}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onMouseEnter={() => idx >= 0 && setHighlightedIndex(idx)}
                            onClick={() => commitSelection(item.code)}
                            className={cn(
                              "flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                              isHighlighted ? "bg-muted" : "hover:bg-muted/60",
                            )}
                          >
                            <span>
                              <span className="font-mono font-semibold">
                                {item.code}
                              </span>{" "}
                              — {pickLocalizedCatalogText(item.description, lang)}
                            </span>
                            {isSelected && (
                              <Check
                                className="h-4 w-4 shrink-0 text-success"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : activeGroup ? (
              <div>
                <button
                  type="button"
                  onClick={() => setActiveCategoryId(null)}
                  className="flex min-h-[48px] w-full items-center gap-2 border-b border-border bg-muted/70 px-4 py-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{activeGroup.label}</span>
                  <span className="sr-only">{copy.backToCategories}</span>
                </button>
                <div className="divide-y divide-border">
                  {visibleOptions.map((opt, idx) => {
                    if (opt.kind !== "code") return null;
                    const isSelected = selectedCode === opt.item.code;
                    const isHighlighted = safeHighlightIndex === idx;
                    return (
                      <button
                        key={opt.id}
                        id={opt.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        onClick={() => commitSelection(opt.item.code)}
                        className={cn(
                          "flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          isHighlighted ? "bg-muted" : "hover:bg-muted/60",
                        )}
                      >
                        <span>
                          <span className="font-mono font-semibold">
                            {opt.item.code}
                          </span>{" "}
                          — {pickLocalizedCatalogText(opt.item.description, lang)}
                        </span>
                        {isSelected && (
                          <Check
                            className="h-4 w-4 shrink-0 text-success"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {visibleOptions.map((opt, idx) => {
                  if (opt.kind !== "category") return null;
                  const isHighlighted = safeHighlightIndex === idx;
                  return (
                    <button
                      key={opt.id}
                      id={opt.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => setActiveCategoryId(opt.group.id)}
                      className={cn(
                        "flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        isHighlighted ? "bg-muted" : "hover:bg-muted/60",
                      )}
                    >
                      <span>{opt.group.label}</span>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
