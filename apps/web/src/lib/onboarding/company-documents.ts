"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  dateKeyOf,
  dateOf,
  OWNERSHIP_PATH_KEYS,
  OWNERSHIP_PATHS,
  type OwnershipPath,
} from "./company-files";
import { getDossier, uploadCompanyDocument, type CompanyDocument } from "./dossier";
import { COMPANY_FILE_TYPES, fileProblem, type CompanyFileType } from "./files";
import { problemOfStatus, type ProofDate, type UploadProblem, type UploadState } from "./people";

/** A file chosen, with the date it had at that moment. */
interface Choice {
  file: File;
  date: string | null;
}

/** The sending of one type of document. Each has its own, so none marks another. */
interface Slot {
  problem: UploadProblem | null;
  /** Chosen last and not sent yet. */
  next: Choice | null;
  /** Memory only: for the "try again". */
  last: Choice | null;
  running: boolean;
  /** Stops the request under way. */
  abort: AbortController | null;
  /** One without an answer may still be stored after a later one. */
  uncertain: boolean;
}

export type UploadsUnderWay = Map<CompanyFileType, Promise<void>>;

/** Outlives the screen: an upload goes on after the person leaves it. */
const underWay: UploadsUnderWay = new Map();

/** What was being sent when the dossier started to be read, which may lack it. */
export const uploadsUnderWay = (): UploadsUnderWay => new Map(underWay);

const warn = (event: BeforeUnloadEvent) => event.preventDefault();

/** Closing the tab stops an upload, whatever screen is open. */
function track(type: CompanyFileType, work: Promise<void>) {
  underWay.set(type, work);
  window.addEventListener("beforeunload", warn);
  void work.then(() => {
    if (underWay.get(type) === work) underWay.delete(type);
    if (underWay.size === 0) window.removeEventListener("beforeunload", warn);
  });
}

export interface CompanyDocumentsSnapshot {
  documents: CompanyDocument[];
  uploads: { [T in CompanyFileType]?: UploadState };
  /** Dates typed, which go with the files. */
  dates: { [T in CompanyFileType]?: ProofDate };
  /** Way chosen to prove who owns the company. */
  path: OwnershipPath;
  /** Whether something was stored that the completeness was not read again for. */
  stale: boolean;
}

/** The path with all its files, or else with some; at first, the one of the design. */
function initialPath(documents: CompanyDocument[]): OwnershipPath {
  const sent = (type: CompanyFileType) => documents.some((item) => item.type === type);
  return (
    OWNERSHIP_PATH_KEYS.find((path) => OWNERSHIP_PATHS[path].every(sent)) ??
    OWNERSHIP_PATH_KEYS.find((path) => OWNERSHIP_PATHS[path].some(sent)) ??
    "articles"
  );
}

/**
 * The documents of the company and their uploads. Lives in memory only: the
 * name of a file must not reach the storage, the URL or a log.
 */
class CompanyDocumentsStore {
  private slots = new Map<CompanyFileType, Slot>();
  private dates: CompanyDocumentsSnapshot["dates"] = {};
  private path: OwnershipPath;
  private stale = false;
  private listeners = new Set<() => void>();
  private snapshot: CompanyDocumentsSnapshot;

  constructor(
    private documents: CompanyDocument[],
    /** Uploads of a screen that was left. */
    private earlier: UploadsUnderWay,
    private onStored: () => void,
  ) {
    this.path = initialPath(documents);
    for (const type of COMPANY_FILE_TYPES) {
      const date = dateOf(type, this.documentOf(type));
      if (date) this.dates[type] = { value: date, text: null };
    }
    this.snapshot = this.compute();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  choosePath = (path: OwnershipPath) => {
    this.path = path;
    this.emit();
  };

  setDate = (type: CompanyFileType, date: ProofDate) => {
    this.dates = { ...this.dates, [type]: date };
    this.emit();
  };

  /** Sends the file, after the one of the same type that is on its way. */
  upload = (type: CompanyFileType, file: File) => {
    const date = dateKeyOf(type) ? (this.dates[type]?.value ?? null) : null;
    this.choose(type, { file, date });
  };

  /** Sends the same file again. */
  retry = (type: CompanyFileType) => {
    const last = this.slots.get(type)?.last;
    if (last) this.choose(type, { ...last, date: this.dates[type]?.value ?? last.date });
  };

  private choose(type: CompanyFileType, choice: Choice) {
    const slot = this.slotOf(type);
    slot.problem = fileProblem(type, choice.file);
    // Also takes the place of a choice that was still waiting.
    slot.next = slot.last = slot.problem ? null : choice;
    if (slot.next && !slot.running) this.start(type, slot, underWay.get(type));
    this.emit();
  }

  /** Waits for what was left on its way, to show how it ended. */
  resume = () => {
    for (const [type, work] of this.earlier) this.start(type, this.slotOf(type), work);
    this.earlier = new Map();
    this.emit();
  };

  /**
   * The screen is gone. A choice that was waiting goes now, and not later, when
   * another account may have signed in.
   */
  leave = () => {
    for (const slot of this.slots.values()) if (slot.next) slot.abort?.abort();
  };

  private slotOf(type: CompanyFileType): Slot {
    let slot = this.slots.get(type);
    if (!slot) {
      slot = { problem: null, next: null, last: null, running: false, abort: null, uncertain: false };
      this.slots.set(type, slot);
    }
    return slot;
  }

  private start(type: CompanyFileType, slot: Slot, earlier?: Promise<void>) {
    slot.running = true;
    track(type, this.run(type, slot, earlier));
  }

  /** One request at a time for each type, so that the last choice is the one kept. */
  private async run(type: CompanyFileType, slot: Slot, earlier?: Promise<void>): Promise<void> {
    if (earlier) {
      await earlier;
      // Read as whoever is signed in now, instead of taking what that screen had.
      if (!slot.next) await this.reread(type).catch(() => {});
    }
    while (slot.next) {
      const choice = slot.next;
      slot.next = null;
      const problem = await this.send(type, choice, slot);
      // Of a choice already replaced, the failure is of no interest.
      if (!slot.next && slot.last === choice) {
        slot.problem = problem;
        if (!problem) slot.last = null;
      }
    }
    slot.running = false;
    this.report();
  }

  private async send(
    type: CompanyFileType,
    { file, date }: Choice,
    slot: Slot,
  ): Promise<UploadProblem | null> {
    const known = this.documentOf(type)?.id;
    const key = dateKeyOf(type);
    slot.abort = new AbortController();
    try {
      const sent = await uploadCompanyDocument(
        type,
        file,
        key && date ? { [key]: date } : {},
        slot.abort.signal,
      );
      this.put(type, { ...sent, type });
      if (!slot.uncertain || slot.next) return null;
      await this.reread(type).catch(() => {});
      slot.uncertain = false;
      return this.documentOf(type)?.id === sent.id ? null : "failed";
    } catch (error) {
      const told = problemOfStatus(error);
      if (told) return told;
      slot.uncertain = true;
      if (slot.next) return "failed";
      // It may have been stored without telling.
      if (!(await this.reread(type).then(() => true, () => false))) return "failed";
      const stored = this.documentOf(type);
      const arrived =
        stored !== undefined &&
        stored.id !== known &&
        stored.sizeBytes === file.size &&
        dateOf(type, stored) === date;
      return arrived ? null : "failed";
    }
  }

  /** Only of this type: the others may have changed since the reading started. */
  private async reread(type: CompanyFileType) {
    const { documentosEmpresa } = await getDossier();
    const stored = documentosEmpresa.find((item) => item.type === type);
    if (stored?.id !== this.documentOf(type)?.id) this.put(type, stored);
  }

  private documentOf = (type: CompanyFileType) => this.documents.find((item) => item.type === type);

  private put(type: CompanyFileType, document: CompanyDocument | undefined) {
    this.documents = this.documents.filter((item) => item.type !== type);
    if (document) this.documents.push(document);
    const date = dateOf(type, document);
    // What was typed meanwhile is of the next file.
    if (date && !this.dates[type]) this.dates = { ...this.dates, [type]: { value: date, text: null } };
    this.stale = true;
    this.emit();
  }

  /** Tells, once for all that was stored, that the completeness is old. */
  private report() {
    const { stale } = this;
    this.stale = false;
    this.emit();
    if (stale) this.onStored();
  }

  private emit() {
    this.snapshot = this.compute();
    this.listeners.forEach((listener) => listener());
  }

  private compute(): CompanyDocumentsSnapshot {
    const uploads: CompanyDocumentsSnapshot["uploads"] = {};
    for (const [type, { problem, running }] of this.slots) {
      if (problem) uploads[type] = { status: "error", problem };
      else if (running) uploads[type] = { status: "sending" };
    }
    const { documents, dates, path, stale } = this;
    return { documents, uploads, dates, path, stale };
  }
}

export interface CompanyDocuments extends CompanyDocumentsSnapshot {
  actions: Pick<CompanyDocumentsStore, "choosePath" | "setDate" | "upload" | "retry"> & {
    /** The state right now, for whoever waited for an upload. */
    current: () => CompanyDocumentsSnapshot;
  };
}

/**
 * The documents step. Mount it above the steps, so that changing the step loses
 * nothing. The arguments are read once, on mount; `earlier` has to be taken
 * before the dossier is read, and `onStored` is called after what was stored.
 */
export function useCompanyDocuments(
  initial: CompanyDocument[],
  earlier: UploadsUnderWay,
  onStored: () => void,
): CompanyDocuments {
  const [store] = useState(() => new CompanyDocumentsStore([...initial], earlier, onStored));
  const [actions] = useState<CompanyDocuments["actions"]>(() => ({
    ...store,
    current: store.getSnapshot,
  }));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    store.resume();
    return store.leave;
  }, [store]);

  return { ...snapshot, actions };
}
