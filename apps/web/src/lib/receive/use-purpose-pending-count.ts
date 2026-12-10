"use client";

import { useEffect, useState } from "react";
import { featureFlags } from "@/lib/feature-flags";
import { listReceivePurposeCodes } from "./api";

const PURPOSE_CODES_UPDATED_EVENT = "bc:receive-purpose-codes-updated";

/**
 * Notifies listeners (such as the Sidebar pending badge) to refetch the
 * server's AWAITING snapshot after a successful submission or 409 conflict.
 * Never passes or mutates a local count — listeners always refetch from API.
 */
export function notifyPurposeCodesUpdated(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PURPOSE_CODES_UPDATED_EVENT));
}

/**
 * Fetches the pending purpose-code count (`pagination.total` from
 * `GET /v1/receive/purpose-codes?purposeCodeStatus=AWAITING&page=1&limit=1`).
 *
 * When `NEXT_PUBLIC_FEATURE_FINALIDADE_RECEBIMENTO` (or `RECEBIMENTOS`) is off,
 * performs zero network calls and always returns `null`.
 */
export function usePurposePendingCount(): number | null {
  const enabled =
    featureFlags.recebimentos && featureFlags.finalidadeRecebimento;
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    const load = () => {
      listReceivePurposeCodes({
        purposeCodeStatus: "AWAITING",
        page: 1,
        limit: 1,
      })
        .then((res) => {
          if (!active) return;
          const total = res?.pagination?.total;
          setCount(
            typeof total === "number" && Number.isFinite(total) && total >= 0
              ? total
              : null,
          );
        })
        .catch(() => {
          if (active) setCount(null);
        });
    };

    load();

    const onUpdated = () => load();
    window.addEventListener(PURPOSE_CODES_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener(PURPOSE_CODES_UPDATED_EVENT, onUpdated);
    };
  }, [enabled]);

  return enabled ? count : null;
}
