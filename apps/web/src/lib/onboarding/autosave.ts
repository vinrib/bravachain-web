"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/** Pause in the typing before a change is sent. */
export const AUTOSAVE_DELAY_MS = 800;

/**
 * `idle`: nothing was changed. `saving`: something is on its way to the API (or
 * about to be). `saved`: the API confirmed everything. `error`: the last request
 * failed and its changes are still here.
 */
export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

export interface AutosaveSnapshot<S> {
  /** What to show: the edits on top of what the API confirmed. */
  values: S;
  status: AutosaveStatus;
  /** Whether closing the page now would lose something. */
  unsaved: boolean;
}

/** One request per section: takes the changed fields, answers with the stored ones. */
export type AutosaveSenders<S> = {
  [K in keyof S]: (changes: Partial<S[K]>) => Promise<Partial<S[K]>>;
};

type Fields = Record<string, unknown>;

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  // Lists and objects come from JSON, so comparing them as JSON is enough.
  return typeof a === "object" && typeof b === "object" && JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Queue behind {@link useAutosave}. Lives in memory only: registration data must
 * not reach the storage, the URL or a log.
 *
 * Each value is in up to three layers: `confirmed` (by the API) < `inFlight`
 * (being sent) < `pending` (typed since). An answer only touches the first, so
 * it can never replace what was typed after the request left.
 */
class AutosaveQueue<S extends object> {
  private confirmed: Map<keyof S, Fields>;
  private inFlight: { section: keyof S; changes: Fields } | null = null;
  /** In the order of the first edit, which is the order they are sent. */
  private pending = new Map<keyof S, Fields>();
  /** Fields of a failed request: the API may or may not have stored them. */
  private uncertain = new Set<string>();
  private failed = false;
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
    this.confirmed = new Map(
      (Object.keys(initial) as Array<keyof S>).map((key) => [key, { ...initial[key] } as Fields]),
    );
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
      const known = field in sending ? sending[field] : this.confirmed.get(section)?.[field];
      if (same(value, known) && !this.uncertain.has(this.id(section, field))) delete next[field];
      else next[field] = value;
    }
    if (Object.keys(next).length > 0) this.pending.set(section, next);
    else this.pending.delete(section);

    this.failed = false;
    this.clearTimer();
    if (this.pending.size > 0) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.start();
      }, AUTOSAVE_DELAY_MS);
    }
    this.emit();
  };

  /** Sends everything now. Resolves whether it was all saved. */
  flush = (): Promise<boolean> => {
    this.clearTimer();
    this.flushing = true;
    return this.start();
  };

  private start(): Promise<boolean> {
    if (this.running) return this.running;
    if (this.pending.size === 0) {
      this.flushing = false;
      return Promise.resolve(true);
    }
    this.failed = false;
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
      const stored = await this.senders[section](changes as Partial<S[keyof S]>);
      // What was sent stays as typed, even if the API stores it in another format.
      this.confirmed.set(section, { ...this.confirmed.get(section), ...stored, ...changes });
      for (const field of Object.keys(changes)) this.uncertain.delete(this.id(section, field));
      this.savedOnce = true;
      return true;
    } catch {
      // Back to the front of the queue, under whatever was typed meanwhile.
      const newer = this.pending.get(section);
      this.pending.delete(section);
      this.pending = new Map([[section, { ...changes, ...newer }], ...this.pending]);
      for (const field of Object.keys(changes)) this.uncertain.add(this.id(section, field));
      this.failed = true;
      this.clearTimer();
      return false;
    } finally {
      this.inFlight = null;
      this.emit();
    }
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
    const values = Object.fromEntries(
      [...this.confirmed].map(([section, fields]) => [
        section,
        {
          ...fields,
          ...(this.inFlight?.section === section ? this.inFlight.changes : null),
          ...this.pending.get(section),
        },
      ]),
    ) as S;
    const unsaved = this.inFlight !== null || this.pending.size > 0;
    const settled = this.savedOnce ? "saved" : "idle";
    return { values, unsaved, status: this.failed ? "error" : unsaved ? "saving" : settled };
  }
}

export interface Autosave<S> extends AutosaveSnapshot<S> {
  /** Changes fields of a section on the screen and schedules the request. */
  edit: <K extends keyof S>(section: K, changes: Partial<S[K]>) => void;
  /** Sends what is pending now; also the "try again". Resolves whether all was saved. */
  flush: () => Promise<boolean>;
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

  return { ...snapshot, edit: queue.edit, flush: queue.flush };
}
