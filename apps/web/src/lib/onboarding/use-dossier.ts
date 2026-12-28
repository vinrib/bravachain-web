"use client";

import { useCallback, useEffect, useState } from "react";
import { getDossier, getDossierCompleteness } from "./dossier";
import { getAveniaTerms } from "./submission";

export interface ReadState<T> {
  /** Last body read, kept while re-reading; `null` when the last read failed. */
  data: T | null;
  failure: unknown;
  /** Whether a first read already finished, with or without success. */
  started: boolean;
  /** Whether a read is under way. */
  loading: boolean;
  reload: () => void;
}

/**
 * Reads on mount and on `reload`. `read` must be a stable function. While
 * `enabled` is false nothing is requested.
 */
function useRead<T>(read: () => Promise<T>, enabled = true): ReadState<T> {
  const [nonce, setNonce] = useState(0);
  const [last, setLast] = useState<{ nonce: number; data: T | null; failure: unknown } | null>(
    null,
  );

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    read().then(
      (data) => {
        if (active) setLast({ nonce, data, failure: null });
      },
      (failure: unknown) => {
        if (active) setLast({ nonce, data: null, failure });
      },
    );
    return () => {
      active = false;
    };
  }, [read, nonce, enabled]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return {
    data: last?.data ?? null,
    failure: last?.failure ?? null,
    started: last !== null,
    loading: enabled && last?.nonce !== nonce,
    reload,
  };
}

export const useDossier = () => useRead(getDossier);
export const useDossierCompleteness = () => useRead(getDossierCompleteness);
export const useAveniaTerms = (enabled: boolean) => useRead(getAveniaTerms, enabled);
