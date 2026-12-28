"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError } from "@/lib/client-api";
import { isDossierLocked } from "./dossier";

/** Pause in the typing before a change is sent. */
export const AUTOSAVE_DELAY_MS = 800;

/**
 * `idle`: nothing was changed. `saving`: something is on its way to the API (or
 * about to be). `saved`: the API confirmed everything. `invalid`: the rest is
 * saved, but some field has to be corrected first. `error`: the last request
 * failed and its changes are still here.
 */
export type AutosaveStatus = "idle" | "saving" | "saved" | "invalid" | "error";

/**
 * Why a field is not saved. `format`: what was typed is not a value yet, so it
 * was not sent. `refused` and `conflict`: the API answered 400 or 409 to it.
 */
export type FieldProblem =
  | { reason: "format"; text: string }
  | { reason: "refused" | "conflict" };

export type FieldProblems<F> = { [K in keyof F]?: FieldProblem };

/** Why the last request failed. Only this code: the answer may quote what was typed. */
export type AutosaveFailure = "unauthorized" | "unknown";

export interface AutosaveSnapshot<S> {
  /** What to show: the edits on top of what the API confirmed. */
  values: S;
  /** Fields to be corrected. The text of a `format` one is only here. */
  problems: { [K in keyof S]: FieldProblems<S[K]> };
  status: AutosaveStatus;
  /** Given with the `error` status. */
  failure: AutosaveFailure | null;
  /** Whether closing the page now would lose something. */
  unsaved: boolean;
}

/** One request per section: takes the changed fields, answers with the stored ones. */
export type AutosaveSenders<S> = {
  [K in keyof S]: (changes: Partial<S[K]>) => Promise<Partial<S[K]>>;
};

type Fields = Record<string, unknown>;

type HeldField =
  | { reason: "format"; text: string }
  | { reason: "refused" | "conflict"; value: unknown };

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  // Lists and objects come from JSON, so comparing them as JSON is enough.
  return typeof a === "object" && typeof b === "object" && JSON.stringify(a) === JSON.stringify(b);
}

/** Answers that are about the content sent: sending it again would change nothing. */
function refusalOf(error: unknown): "refused" | "conflict" | null {
  // A locked registration is not about any field: the changes stay to be sent.
  if (!(error instanceof ApiError) || isDossierLocked(error)) return null;
  if (error.status === 400) return "refused";
  return error.status === 409 ? "conflict" : null;
}

function failureOf(error: unknown): AutosaveFailure {
  return error instanceof ApiError && error.status === 401 ? "unauthorized" : "unknown";
}

/**
 * Queue behind {@link useAutosave}. Lives in memory only: registration data must
 * not reach the storage, the URL or a log.
 *
 * Each value is in up to three layers: `confirmed` (by the API) < `inFlight`
 * (being sent) < `pending` (typed since). An answer only touches the first, so
 * it can never replace what was typed after the request left. A field that
 * cannot be saved leaves these layers for `held`, so it never blocks the others.
 */
class AutosaveQueue<S extends object> {
  private confirmed: Map<keyof S, Fields>;
  private inFlight: { section: keyof S; changes: Fields } | null = null;
  /** In the order of the first edit, which is the order they are sent. */
  private pending = new Map<keyof S, Fields>();
  private held: Map<keyof S, Map<string, HeldField>>;
  /** Fields of a failed request: the API may or may not have stored them. */
  private uncertain = new Set<string>();
  private failure: AutosaveFailure | null = null;
  private savedOnce = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<boolean> | null = null;
  private flushing = false;
  private listeners = new Set<() => void>();
  private snapshot: AutosaveSnapshot<S>;

  constructor(
    initial: S,
    private senders: AutosaveSenders<S>,
  ) {
    const sections = Object.keys(initial) as Array<keyof S>;
    this.confirmed = new Map(sections.map((key) => [key, { ...initial[key] } as Fields]));
    this.held = new Map(sections.map((key) => [key, new Map<string, HeldField>()]));
    this.snapshot = this.compute();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  edit = <K extends keyof S>(section: K, changes: Partial<S[K]>) => {
    const sending = this.inFlight?.section === section ? this.inFlight.changes : {};
    const next: Fields = { ...this.pending.get(section) };
    for (const [field, value] of Object.entries(changes)) {
      this.held.get(section)?.delete(field);
      const known = field in sending ? sending[field] : this.confirmed.get(section)?.[field];
      if (same(value, known) && !this.uncertain.has(this.id(section, field))) delete next[field];
      else next[field] = value;
    }
    this.setPending(section, next);
    this.schedule();
  };

  hold = <K extends keyof S>(section: K, field: keyof S[K], text: string) => {
    const next: Fields = { ...this.pending.get(section) };
    delete next[String(field)];
    this.setPending(section, next);
    this.held.get(section)?.set(String(field), { reason: "format", text });
    this.schedule();
  };

  /** Sends everything now. Resolves whether it was all saved, held fields included. */
  flush = async (): Promise<boolean> => {
    this.clearTimer();
    this.flushing = true;
    return (await this.start()) && !this.hasHeld();
  };

  private setPending(section: keyof S, changes: Fields) {
    if (Object.keys(changes).length > 0) this.pending.set(section, changes);
    else this.pending.delete(section);
  }

  private schedule() {
    this.failure = null;
    this.clearTimer();
    if (this.pending.size > 0) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.start();
      }, AUTOSAVE_DELAY_MS);
    }
    this.emit();
  }

  private start(): Promise<boolean> {
    if (this.running) return this.running;
    if (this.pending.size === 0) {
      this.flushing = false;
      // What had failed was typed over since: there is nothing to try again.
      if (this.failure) {
        this.failure = null;
        this.emit();
      }
      return Promise.resolve(true);
    }
    this.failure = null;
    this.running = this.run();
    return this.running;
  }

  private async run(): Promise<boolean> {
    let ok = true;
    // A running timer means the person is still typing: its end sends the rest.
    while (ok && this.pending.size > 0 && (this.flushing || !this.timer)) {
      ok = await this.sendNext();
    }
    this.flushing = false;
    this.running = null;
    return ok;
  }

  private async sendNext(): Promise<boolean> {
    const [section, changes] = this.pending.entries().next().value!;
    this.pending.delete(section);
    this.inFlight = { section, changes };
    this.emit();
    try {
      await this.deliver(section, changes);
      return true;
    } catch (error) {
      // Back to the front of the queue, under whatever was typed meanwhile.
      const unsent = this.inFlight.changes;
      const newer = this.pending.get(section);
      this.pending.delete(section);
      const back = { ...unsent, ...newer };
      // Typed over with something that cannot be sent: the older value is gone.
      for (const field of this.held.get(section)!.keys()) delete back[field];
      if (Object.keys(back).length > 0) this.pending = new Map([[section, back], ...this.pending]);
      for (const field of Object.keys(unsent)) this.uncertain.add(this.id(section, field));
      this.failure = failureOf(error);
      this.clearTimer();
      return false;
    } finally {
      this.inFlight = null;
      this.emit();
    }
  }

  /**
   * Sends the changes. The API refuses a body as a whole, so a refused one is
   * sent again in halves until only the field at fault is left out.
   */
  private async deliver(section: keyof S, changes: Fields): Promise<void> {
    let stored: Fields;
    try {
      stored = (await this.senders[section](changes as Partial<S[keyof S]>)) as Fields;
    } catch (error) {
      const reason = refusalOf(error);
      if (!reason) throw error;
      const entries = Object.entries(changes);
      if (entries.length > 1) {
        const middle = Math.ceil(entries.length / 2);
        await this.deliver(section, Object.fromEntries(entries.slice(0, middle)));
        await this.deliver(section, Object.fromEntries(entries.slice(middle)));
        return;
      }
      const held = this.held.get(section)!;
      for (const [field, value] of entries) {
        const typedSince = field in (this.pending.get(section) ?? {}) || held.has(field);
        if (!typedSince) held.set(field, { reason, value });
      }
      this.settle(changes);
      return;
    }
    // What was sent stays as typed, even if the API stores it in another format.
    this.confirmed.set(section, { ...this.confirmed.get(section), ...stored, ...changes });
    for (const field of Object.keys(changes)) this.uncertain.delete(this.id(section, field));
    this.savedOnce = true;
    this.settle(changes);
  }

  /** Takes answered fields out of the flight, which may still have others. */
  private settle(changes: Fields) {
    if (!this.inFlight) return;
    this.inFlight = {
      ...this.inFlight,
      changes: Object.fromEntries(
        Object.entries(this.inFlight.changes).filter(([field]) => !(field in changes)),
      ),
    };
  }

  private hasHeld(): boolean {
    return [...this.held.values()].some((fields) => fields.size > 0);
  }

  private id(section: keyof S, field: string): string {
    return `${String(section)}.${field}`;
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private emit() {
    this.snapshot = this.compute();
    this.listeners.forEach((listener) => listener());
  }

  private compute(): AutosaveSnapshot<S> {
    const values: Array<[keyof S, Fields]> = [];
    const problems: Array<[keyof S, Record<string, FieldProblem>]> = [];
    for (const [section, fields] of this.confirmed) {
      const shown: Fields = {
        ...fields,
        ...(this.inFlight?.section === section ? this.inFlight.changes : null),
        ...this.pending.get(section),
      };
      const wrong: Record<string, FieldProblem> = {};
      for (const [field, held] of this.held.get(section)!) {
        if (held.reason === "format") {
          wrong[field] = held;
        } else {
          shown[field] = held.value;
          wrong[field] = { reason: held.reason };
        }
      }
      values.push([section, shown]);
      problems.push([section, wrong]);
    }

    const sending = this.inFlight !== null || this.pending.size > 0;
    let status: AutosaveStatus = this.savedOnce ? "saved" : "idle";
    if (this.hasHeld()) status = "invalid";
    if (sending) status = "saving";
    if (this.failure) status = "error";
    return {
      values: Object.fromEntries(values) as S,
      problems: Object.fromEntries(problems) as AutosaveSnapshot<S>["problems"],
      status,
      failure: this.failure,
      unsaved: sending || this.hasHeld(),
    };
  }
}

export interface Autosave<S> extends AutosaveSnapshot<S> {
  /** Changes fields of a section on the screen and schedules the request. */
  edit: <K extends keyof S>(section: K, changes: Partial<S[K]>) => void;
  /** Keeps what was typed in a field while it is not a value that can be sent. */
  hold: <K extends keyof S>(section: K, field: keyof S[K], text: string) => void;
  /** Sends what is pending now; also the "try again". Resolves whether all was saved. */
  flush: () => Promise<boolean>;
  /** The state right now, for whoever waited for a flush. */
  current: () => AutosaveSnapshot<S>;
}

/**
 * Saves a form in the background, one request at a time. `initial` and `senders`
 * are read once, on mount. Mount it above the steps, so that changing the step
 * does not drop the queue.
 */
export function useAutosave<S extends object>(
  initial: S,
  senders: AutosaveSenders<S>,
): Autosave<S> {
  const [queue] = useState(() => new AutosaveQueue(initial, senders));
  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const { unsaved } = snapshot;

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  // Leaving by the menu: the request goes on after the screen is gone.
  useEffect(() => () => void queue.flush(), [queue]);

  return {
    ...snapshot,
    edit: queue.edit,
    hold: queue.hold,
    flush: queue.flush,
    current: queue.getSnapshot,
  };
}
