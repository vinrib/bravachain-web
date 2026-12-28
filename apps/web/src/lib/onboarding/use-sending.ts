"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/client-api";
import {
  getDossierCompleteness,
  isDossierDisabled,
  isDossierLocked,
  type MissingItem,
} from "./dossier";
import { isComplete } from "./requirements";
import {
  acceptAveniaTerms,
  isLocked,
  missingOfError,
  prepareAccount,
  sendSubmission,
  type AveniaTerms,
} from "./submission";
import type { ReadState } from "./use-dossier";
import type { SubmissionState } from "./use-submission";

/** Why nothing was sent, or what to do next. Each one has its text. */
type Problem =
  | "unsaved"
  | "file"
  | "checkFailed"
  | "accountNotReady"
  | "accountFailed"
  | "termsChanged"
  | "termsNotAccepted"
  | "termsFailed"
  | "alreadyVerified"
  | "resendUnavailable"
  | "expired"
  | "notSent"
  | "notArrived"
  /** Not known whether it arrived: nothing can be sent before the situation is read. */
  | "unknown";
export type SendingNotice = { kind: Problem } | { kind: "incomplete"; items: MissingItem[] };

/** What did not get to the registration, after waiting for everything on its way. */
export type Unsettled = "unsaved" | "file" | null;

type Task = "send" | "prepare" | "check";

const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : undefined);

/** Whether the request may have been carried out, even without a good answer. */
const isUncertain = (error: unknown) =>
  !(error instanceof ApiError) || error.status >= 500 || error.status === 408;

/**
 * The account at Avenia, the acceptance of its terms and the sending. Each one
 * only starts on a click, one at a time, and nothing is ever repeated by itself.
 */
export function useSending({
  submission,
  terms,
  settle,
  reloadCompleteness,
  onSupport,
  onBusy,
}: {
  submission: SubmissionState;
  terms: ReadState<AveniaTerms>;
  /** Waits for what is being saved or uploaded. */
  settle: () => Promise<Unsettled>;
  reloadCompleteness: () => void;
  /** Only the help center can solve it from here. */
  onSupport: () => void;
  onBusy: (busy: boolean) => void;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<SendingNotice | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  /** The version whose box is ticked, so that a new one comes not ticked. */
  const [acceptedVersion, setAcceptedVersion] = useState<number | null>(null);
  /** Not a state: the second click of a double one comes before the screen changes. */
  const running = useRef(false);
  const onScreen = useRef(true);

  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

  /** Failures that take the person out of the review. */
  function leaves(error: unknown): boolean {
    if (isDossierDisabled(error)) {
      submission.fail(error);
      return true;
    }
    if (codeOf(error) === "EMAIL_NOT_VERIFIED") {
      router.replace("/confirmar-email?reason=email_not_verified");
      return true;
    }
    return false;
  }

  async function run(name: Task, work: () => Promise<SendingNotice | null>) {
    if (running.current) return;
    running.current = true;
    setTask(name);
    setNotice(null);
    onBusy(true);
    try {
      setNotice(await work());
    } finally {
      running.current = false;
      setTask(null);
      onBusy(false);
    }
  }

  /** Reads where it stands. When it is on its way, the card takes the screen. */
  async function readSituation(otherwise: Problem): Promise<SendingNotice | null> {
    const now = await submission.read();
    if (!now) return { kind: "unknown" };
    return isLocked(now) ? null : { kind: otherwise };
  }

  /** What any of the requests may answer; `undefined` when it is something else. */
  async function explain(error: unknown): Promise<SendingNotice | null | undefined> {
    if (leaves(error)) return null;
    if (error instanceof ApiError && error.status === 401) return { kind: "expired" };
    if (isDossierLocked(error)) return readSituation("notSent");
    switch (codeOf(error)) {
      case "dossier_incomplete":
        reloadCompleteness();
        return { kind: "incomplete", items: missingOfError(error as ApiError) };
      case "account_needs_support":
      case "resend_needs_support":
        onSupport();
        return null;
      case "account_not_ready":
        terms.reload();
        return { kind: "accountNotReady" };
      case "terms_version_changed":
      case "terms_not_accepted":
        setAcceptedVersion(null);
        terms.reload();
        return {
          kind: codeOf(error) === "terms_not_accepted" ? "termsNotAccepted" : "termsChanged",
        };
      case "already_verified":
        return readSituation("alreadyVerified");
      case "resend_unavailable":
        return readSituation("resendUnavailable");
    }
    return undefined;
  }

  async function deliver(
    platformVersion: string,
    toAccept: number | null,
    again: boolean,
  ): Promise<SendingNotice | null> {
    const unsettled = await settle();
    if (unsettled) return { kind: unsettled };
    if (!onScreen.current) return null;

    // What was just saved may have changed it.
    try {
      if (!isComplete(await getDossierCompleteness())) {
        reloadCompleteness();
        return { kind: "incomplete", items: [] };
      }
    } catch (error) {
      return (await explain(error)) ?? { kind: "checkFailed" };
    }
    if (!onScreen.current) return null;

    if (toAccept !== null) {
      try {
        await acceptAveniaTerms(toAccept);
      } catch (error) {
        const known = await explain(error);
        if (known !== undefined) return known;
        // It may have been recorded without telling.
        terms.reload();
        return { kind: "termsFailed" };
      }
      if (!onScreen.current) return null;
    }

    try {
      const sent = await sendSubmission(platformVersion, { again });
      submission.put(sent);
      return isLocked(sent) ? null : { kind: "notSent" };
    } catch (error) {
      if (toAccept !== null) terms.reload();
      const known = await explain(error);
      if (known !== undefined) return known;
      return isUncertain(error) ? readSituation("notArrived") : { kind: "notSent" };
    }
  }

  async function openAccount(): Promise<SendingNotice | null> {
    const unsettled = await settle();
    if (unsettled) return { kind: unsettled };
    if (!onScreen.current) return null;
    try {
      await prepareAccount();
      terms.reload();
      return null;
    } catch (error) {
      const known = await explain(error);
      if (known !== undefined) return known;
      // It may have been created without telling.
      terms.reload();
      return { kind: "accountFailed" };
    }
  }

  const { failure } = terms;
  useEffect(() => {
    if (failure) leaves(failure);
    // Once for each failure, and not whenever a function changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failure]);

  return {
    notice,
    task,
    acceptedVersion,
    setAcceptedVersion,
    /** `toAccept`: version of the terms of Avenia still to be accepted, if any. */
    send: (platformVersion: string, toAccept: number | null, again: boolean) =>
      void run("send", () => deliver(platformVersion, toAccept, again)),
    prepare: () => void run("prepare", openAccount),
    check: () => void run("check", () => readSituation("notArrived")),
  };
}
