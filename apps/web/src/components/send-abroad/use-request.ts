"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { failureReason, type FailureReason } from "@/lib/send-abroad/errors";

export type RequestState<T> =
  | { status: "loading" }
  /** `at`: when the answer got here. */
  | { status: "ready"; data: T; at: number }
  | { status: "error"; reason: FailureReason };

/**
 * Loads on mount and whenever `key` changes, dropping the answer of an older
 * key. `null` asks for nothing. `delay` waits for the person to stop typing.
 */
export function useRequest<T>(
  key: string | null,
  run: (signal: AbortSignal) => Promise<T>,
  delay = 0,
): { state: RequestState<T>; reload: () => void } {
  const [round, setRound] = useState(0);
  const [settled, setSettled] = useState<{ id: string; state: RequestState<T> } | null>(null);
  const id = key === null ? null : `${round}:${key}`;
  const start = useEffectEvent(run);

  useEffect(() => {
    if (id === null) return;
    const controller = new AbortController();
    const settle = (state: RequestState<T>) => {
      if (!controller.signal.aborted) setSettled({ id, state });
    };
    const timer = setTimeout(() => {
      start(controller.signal).then(
        (data) => settle({ status: "ready", data, at: Date.now() }),
        (error: unknown) => settle({ status: "error", reason: failureReason(error) }),
      );
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, delay]);

  return {
    state: settled && settled.id === id ? settled.state : { status: "loading" },
    reload: () => setRound((current) => current + 1),
  };
}
