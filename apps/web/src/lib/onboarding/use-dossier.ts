"use client";

import { useCallback, useEffect, useState } from "react";
import { getDossier, getDossierCompleteness } from "./dossier";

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

/** Reads on mount and on `reload`. `read` must be a stable function. */
function useRead<T>(read: () => Promise<T>): ReadState<T> {
  const [nonce, setNonce] = useState(0);
  const [last, setLast] = useState<{ nonce: number; data: T | null; failure: unknown } | null>(
    null,
  );

  useEffect(() => {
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
  }, [read, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return {
    data: last?.data ?? null,
    failure: last?.failure ?? null,
    started: last !== null,
    loading: last?.nonce !== nonce,
    reload,
  };
}

export const useDossier = () => useRead(getDossier);
export const useDossierCompleteness = () => useRead(getDossierCompleteness);
