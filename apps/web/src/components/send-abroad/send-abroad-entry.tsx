"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ErrorState } from "@/components/ui/state";
import { getAvailability, getSessionUserId, listPayouts } from "@/lib/send-abroad/api";
import { attemptStore, type SendAttempt } from "@/lib/send-abroad/attempt";
import type { FailureReason } from "@/lib/send-abroad/errors";
import type { Availability } from "@/lib/send-abroad/types";
import { Loading, NotEnabled, PageHeader, PlatformNotice, Unavailable } from "./parts";
import { SendAbroadFlow } from "./send-abroad-flow";
import { UnresolvedSend } from "./unresolved-send";
import { useRequest } from "./use-request";

/** `/enviar-exterior`: what the account can do, then the open send or a new one. */
export function SendAbroadEntry() {
  const t = useTranslations("sendAbroad");
  const { state, reload } = useRequest("entry", async (signal) => {
    // The list is behind the flag of the sending, which the others are not.
    const [userId, availability] = await Promise.all([
      getSessionUserId(signal),
      getAvailability(signal),
      listPayouts(signal),
    ]);
    return { userId, availability };
  });

  if (state.status === "ready") return <Ready {...state.data} />;
  return (
    <Page>
      {state.status === "loading" ? (
        <Loading />
      ) : state.reason === "disabled" ? (
        <Unavailable />
      ) : state.reason === "notEnabled" || state.reason === "accountNotReady" ? (
        <NotEnabled />
      ) : (
        <ErrorState message={t("entry.error")} onRetry={reload} retryLabel={t("retry")} />
      )}
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  const t = useTranslations("sendAbroad");
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      {children}
      <PlatformNotice />
    </div>
  );
}

function Ready({ userId, availability }: { userId: string; availability: Availability }) {
  const [store] = useState(() => attemptStore(userId));
  const [open, setOpen] = useState<{
    attempt: SendAttempt;
    reason: FailureReason | null;
  } | null>(() => {
    const attempt = store.read();
    return attempt && { attempt, reason: null };
  });

  if (open) {
    return (
      <Page>
        <UnresolvedSend store={store} {...open} onChange={setOpen} />
      </Page>
    );
  }
  // Every send leaves the account in reais. The other fields are not a rule of
  // the API for each currency, except the one of USD, seen in the first step.
  if (availability.brlUnlocked === false) {
    return (
      <Page>
        <NotEnabled />
      </Page>
    );
  }
  return (
    <SendAbroadFlow
      store={store}
      usdLocked={availability.swiftUsdUnlocked === false}
      onUnresolved={(attempt, reason) => setOpen({ attempt, reason })}
    />
  );
}
