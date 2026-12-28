"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSubmission, type Submission } from "./submission";

/** Between two readings while the registration is on its way to Avenia. */
export const SITUATION_POLL_MS = 15_000;

export interface SubmissionState {
  /** The last situation read, kept when a later reading fails. */
  data: Submission | null;
  /** Of the last reading. */
  failure: unknown;
  /** Reads it again. Resolves with the situation, or `null` when it failed. */
  read: () => Promise<Submission | null>;
  /** Takes a situation that came in another answer. */
  put: (submission: Submission) => void;
  /** Takes a failure of another request that is about the whole registration. */
  fail: (failure: unknown) => void;
}

/**
 * Where the submission stands. Read on mount, and again while it is being sent.
 * While `enabled` is false nothing is requested.
 */
export function useSubmission(enabled = true): SubmissionState {
  const [state, setState] = useState<{ data: Submission | null; failure: unknown }>({
    data: null,
    failure: null,
  });
  /** So that an older reading never replaces something newer. */
  const turn = useRef(0);

  const put = useCallback((data: Submission) => {
    turn.current += 1;
    setState({ data, failure: null });
  }, []);

  const fail = useCallback((failure: unknown) => {
    turn.current += 1;
    setState(({ data }) => ({ data, failure }));
  }, []);

  const read = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const data = await getSubmission();
      if (mine === turn.current) setState({ data, failure: null });
      return data;
    } catch (failure) {
      if (mine === turn.current) setState(({ data }) => ({ data, failure }));
      return null;
    }
  }, []);

  useEffect(() => {
    if (enabled) void read();
  }, [enabled, read]);

  const sending = state.data?.situacao === "enviando";
  useEffect(() => {
    if (!sending) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const isVisible = () => document.visibilityState === "visible";
    const plan = () => {
      clearTimeout(timer);
      if (!over && isVisible()) timer = setTimeout(again, SITUATION_POLL_MS);
    };
    const again = () => void read().then(plan);
    const onVisibility = () => {
      clearTimeout(timer);
      if (isVisible()) again();
    };
    plan();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [sending, read]);

  return { ...state, read, put, fail };
}
