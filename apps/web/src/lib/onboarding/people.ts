"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError } from "@/lib/client-api";
import type { AutosaveFailure, FieldProblems } from "./autosave";
import {
  createPerson,
  deletePerson,
  getDossier,
  isDossierLocked,
  setTermsPerson,
  updatePerson,
  uploadPersonDocument,
  type Person,
  type PersonFields,
} from "./dossier";
import {
  ADDRESS_PROOF,
  documentOfFile,
  fileProblem,
  POWERS_PROOF,
  type PersonFileType,
} from "./files";

/** Parts of the form, which are its steps on a phone. In screen order. */
export const PERSON_PARTS: ReadonlyArray<ReadonlyArray<keyof PersonFields & string>> = [
  ["fullName", "cpf", "dateOfBirth", "nationality", "birthCountry"],
  ["roles", "ownershipPercent", "ownershipIsIndirect", "officerTitle", "email", "phone"],
  ["addressStreet", "addressCity", "addressState", "addressPostalCode", "addressCountry"],
  ["docType", "docNumber", "docIssuerCountry", "docExpiryDate"],
];
const FIELDS = PERSON_PARTS.flat();

const EMPTY: PersonFields = {
  fullName: null,
  cpf: null,
  dateOfBirth: null,
  nationality: null,
  birthCountry: null,
  roles: [],
  ownershipPercent: null,
  ownershipIsIndirect: null,
  officerTitle: null,
  email: null,
  phone: null,
  addressStreet: null,
  addressCity: null,
  addressState: null,
  addressPostalCode: null,
  addressCountry: null,
  docType: null,
  docNumber: null,
  docIssuerCountry: null,
  docExpiryDate: null,
};

export const isPartner = ({ roles }: Pick<PersonFields, "roles">) => roles.includes("SOCIO");
export const isAdministrator = ({ roles }: Pick<PersonFields, "roles">) => roles.includes("ADMIN");

/**
 * `person`: the person has to be corrected before the file can go. `refused`:
 * the API did not take the file. The first three are not worth trying again.
 */
export type UploadProblem = "tooLarge" | "wrongType" | "refused" | "person" | "expired" | "failed";
export type UploadState = { status: "sending" } | { status: "error"; problem: UploadProblem };

/** The person open in the form, with what was typed and not saved yet. */
export interface PersonDraft {
  /** Changes when another person is opened. */
  key: number;
  /** `null` until the person exists in the API. */
  id: string | null;
  values: PersonFields;
  problems: FieldProblems<PersonFields>;
  /** A save was tried without the name, the one thing the API demands. */
  nameMissing: boolean;
  /** Part shown on a phone. */
  part: number;
  dirty: boolean;
  saving: boolean;
  /** `refused`: the API did not take the body, nor said which field it was. */
  failure: AutosaveFailure | "refused" | null;
  uploads: { [T in PersonFileType]?: UploadState };
  /** Date of the proof of address, which goes with the file. */
  proofDate: ProofDate;
}

/** `text`: what was typed, while it is not a date. */
export interface ProofDate {
  value: string | null;
  text: string | null;
}

export interface PeopleSnapshot {
  people: Person[];
  /** Whether something was stored that the completeness was not read again for. */
  stale: boolean;
  /** While a new form waits for the list to have whom a closed one may have created. */
  adding: "waiting" | "failed" | null;
  draft: PersonDraft | null;
  terms: { saving: string | null; failed: boolean };
  /** Whether closing the page now would lose something. */
  unsaved: boolean;
}

type Changes = Partial<PersonFields>;

/** A POST that may have created the person without telling. */
interface Attempt {
  /** Who was there before it. */
  known: Set<string>;
  names: Set<string>;
}

interface OpenPerson {
  key: number;
  id: string | null;
  stored: PersonFields;
  changes: Changes;
  problems: FieldProblems<PersonFields>;
  nameMissing: boolean;
  part: number;
  failure: PersonDraft["failure"];
  /** Fields of a failed request: the API may or may not have stored them. */
  uncertain: Set<string>;
  /** Counts the edits, to tell whether a running save has them all. */
  version: number;
  running: { version: number; sent: Changes; done: Promise<boolean> } | null;
  /** Closed by the person: nothing else of it is to be stored. */
  closed: boolean;
  attempt: Attempt | null;
  proofDate: ProofDate;
  uploads: Map<PersonFileType, UploadState>;
  /** Memory only: for the "try again". */
  files: Map<PersonFileType, File>;
  sending: Map<PersonFileType, Promise<boolean>>;
}

function same(a: unknown, b: unknown): boolean {
  return Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b);
}

/** Whether the request may have been carried out, even without a good answer. */
function isUncertain(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500 || error.status === 408;
}

const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : null);

const PROBLEMS: Record<number, UploadProblem> = { 400: "refused", 401: "expired", 413: "tooLarge" };

/** The answers that say what happened to a file; `null` for any other failure. */
export const problemOfStatus = (error: unknown): UploadProblem | null =>
  PROBLEMS[statusOf(error) ?? 0] ?? null;

/** A field the chosen role does not show cannot hold the person. */
const isShown = (values: PersonFields, field: string) =>
  field !== "ownershipPercent" || isPartner(values);

/** First field to correct, in screen order. */
export function fieldToCorrect(
  draft: Pick<PersonDraft, "values" | "problems" | "nameMissing">,
): (keyof PersonFields & string) | null {
  return (
    FIELDS.find(
      (field) =>
        (field === "fullName" && draft.nameMissing) ||
        (draft.problems[field] && isShown(draft.values, field)),
    ) ?? null
  );
}

/** Whether something typed is not a value yet, which holds the buttons. */
export function isMalformed(draft: Pick<PersonDraft, "values" | "problems">, part?: number) {
  return (part === undefined ? FIELDS : PERSON_PARTS[part]!).some(
    (field) => draft.problems[field]?.reason === "format" && isShown(draft.values, field),
  );
}

/**
 * The people of the registration and the one open in the form. Lives in memory
 * only: personal data must not reach the storage, the URL or a log.
 */
class PeopleStore {
  private people: Person[];
  private open: OpenPerson | null = null;
  private terms: PeopleSnapshot["terms"] = { saving: null, failed: false };
  private lastKey = 0;
  private stale = false;
  /** Closed form whose creation may have worked. Only to wait for it: never to change it. */
  private unsettled: OpenPerson | null = null;
  private adding: PeopleSnapshot["adding"] = null;
  private listeners = new Set<() => void>();
  private snapshot: PeopleSnapshot;

  constructor(
    initial: Person[],
    private onStored: () => void,
  ) {
    this.people = initial;
    this.snapshot = this.compute();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  // --- Form -----------------------------------------------------------------

  /**
   * Opens a new person. After a creation whose outcome is not known, the list
   * is updated first, so that nobody types again who is already there.
   */
  add = async (): Promise<void> => {
    if (this.open || this.adding === "waiting") return;
    if (this.unsettled) {
      this.adding = "waiting";
      this.emit();
      try {
        await this.unsettled.running?.done;
        await this.reread();
        this.unsettled = null;
        this.adding = null;
      } catch {
        this.adding = "failed";
      }
      this.emit();
      this.report();
      if (this.adding || this.open) return;
    }
    this.start();
  };

  edit = (id: string) => {
    const person = this.people.find((item) => item.id === id);
    if (person && this.adding !== "waiting") this.start(person);
  };

  private start(person?: Person) {
    const proof = person?.documents.find((item) => item.type === ADDRESS_PROOF);
    this.open = {
      key: ++this.lastKey,
      id: person?.id ?? null,
      stored: person?.fields ?? EMPTY,
      changes: {},
      problems: {},
      nameMissing: false,
      part: 0,
      failure: null,
      uncertain: new Set(),
      version: 0,
      running: null,
      closed: false,
      attempt: null,
      proofDate: { value: proof?.issuedAt ?? null, text: null },
      uploads: new Map(),
      files: new Map(),
      sending: new Map(),
    };
    this.adding = null;
    this.emit();
  }

  /** Closes the form and forgets what was not saved. */
  close = () => {
    if (this.open) {
      this.open.closed = true;
      if (this.open.attempt) this.unsettled = this.open;
    }
    this.open = null;
    this.emit();
  };

  showPart = (part: number) => {
    if (!this.open) return;
    this.open.part = part;
    this.emit();
  };

  change = (changes: Changes) => {
    const open = this.open;
    if (!open) return;
    for (const [field, value] of Object.entries(changes)) {
      const key = field as keyof PersonFields;
      delete open.problems[key];
      // One on its way is about to be the stored one, whatever is stored now.
      const settled = !open.uncertain.has(key) && !(open.running && key in open.running.sent);
      if (settled && same(value, open.stored[key])) delete open.changes[key];
      else Object.assign(open.changes, { [key]: value });
    }
    this.edited(open);
  };

  /** Keeps what was typed in a field while it is not a value that can be sent. */
  hold = (field: keyof PersonFields, text: string) => {
    const open = this.open;
    if (!open) return;
    delete open.changes[field];
    open.problems[field] = { reason: "format", text };
    this.edited(open);
  };

  /** The number, the country and the expiry are of one document: they do not go to another. */
  chooseDocument = (kind: string) => {
    const open = this.open;
    if (!open) return;
    const current = this.valuesOf(open).docType;
    if (current === null) return this.change({ docType: kind });
    if (current === kind) return;
    const { docNumber, docIssuerCountry, docExpiryDate } =
      open.stored.docType === kind ? open.stored : EMPTY;
    this.change({ docType: kind, docNumber, docIssuerCountry, docExpiryDate });
  };

  dateProof = (proofDate: ProofDate) => {
    if (!this.open) return;
    this.open.proofDate = proofDate;
    this.emit();
  };

  private edited(open: OpenPerson) {
    open.version += 1;
    open.failure = null;
    if (this.valuesOf(open).fullName) open.nameMissing = false;
    this.emit();
  }

  /**
   * Saves the person, waits for the files on their way and closes the form.
   * Resolves whether it closed; otherwise the reason is in the draft. On the
   * way out, a new person with nothing typed is only closed.
   */
  finish = async ({ leaving = false } = {}): Promise<boolean> => {
    const open = this.open;
    if (!open) return true;
    if (!leaving && open.id === null && !this.isDirty(open)) {
      open.nameMissing = true;
      this.emit();
      return false;
    }
    // Again if something was typed meanwhile.
    while (this.isDirty(open)) {
      if (isMalformed(this.toDraft(open))) return false;
      const saved = await this.save(open);
      this.report();
      if (open.closed) return true;
      if (!saved) return false;
    }
    const failed = await Promise.all(
      [...open.sending].map(async ([type, sent]) => ((await sent) ? null : documentOfFile(type) ?? type)),
    );
    // The file of a document that is not the chosen one anymore holds nothing.
    const { docType } = this.valuesOf(open);
    const holds = failed.some(
      (of) => of !== null && (of === ADDRESS_PROOF || of === POWERS_PROOF || of === docType),
    );
    if (holds || this.isDirty(open)) return false;
    if (this.open === open) this.close();
    return true;
  };

  /** Leaving by the menu: what can be saved is, after the screen is gone. */
  leave = () => {
    const open = this.open;
    if (open && this.isDirty(open)) void this.save(open);
  };

  /** Sends what is valid, one request at a time. Resolves whether it was saved. */
  private async save(open: OpenPerson): Promise<boolean> {
    while (open.running) {
      // A second click, or a second file: the same person is already on the way.
      if (open.running.version === open.version) return open.running.done;
      await open.running.done;
    }
    if (open.closed) return false;
    if (!this.valuesOf(open).fullName?.trim()) {
      open.nameMissing = true;
      this.emit();
      return false;
    }
    if (open.id !== null && Object.keys(open.changes).length === 0) return true;
    const sent = { ...open.changes };
    const done = this.deliver(open, sent).finally(() => {
      open.running = null;
      this.emit();
    });
    open.running = { version: open.version, sent, done };
    this.emit();
    return done;
  }

  private async deliver(open: OpenPerson, changes: Changes): Promise<boolean> {
    open.failure = null;
    let sent = changes;
    try {
      if (open.id !== null) {
        await updatePerson(open.id, sent);
      } else {
        const outcome = await this.create(open, sent);
        if (outcome !== "created") {
          // Cancelled: whoever was created is in the list, and is left as is.
          if (open.closed) return true;
          sent = this.adopt(open, sent);
          await updatePerson(open.id!, sent);
        }
      }
    } catch (error) {
      this.explain(open, sent, error);
      return false;
    }
    open.stored = { ...open.stored, ...sent };
    for (const field of Object.keys(sent) as Array<keyof PersonFields>) {
      open.uncertain.delete(field);
      if (field in open.changes && same(open.changes[field], sent[field])) {
        delete open.changes[field];
      }
    }
    this.put(open.id!, (person) => ({ ...person, fields: open.stored }));
    return true;
  }

  /**
   * Creates the person, once: after a POST without an answer, the registration
   * is read again and the person that is there is used, instead of a new one.
   * Only within one form: another one is of another person.
   */
  private async create(open: OpenPerson, sent: Changes): Promise<"created" | "found" | "cancelled"> {
    const retrying = open.attempt !== null;
    if (open.attempt) {
      if (await this.findCreated(open, open.attempt)) return "found";
      if (open.closed) return "cancelled";
    }
    open.attempt ??= {
      known: new Set(this.people.map((person) => person.id)),
      names: new Set(),
    };
    open.attempt.names.add(sent.fullName!);
    try {
      open.id = await createPerson(sent);
    } catch (error) {
      if (!isUncertain(error) && !retrying) {
        this.settle(open);
        throw error;
      }
      // Unread, the attempt stays open, and the next save starts by reading.
      if (await this.findCreated(open, open.attempt).catch(() => false)) return "found";
      throw error;
    }
    this.settle(open);
    return "created";
  }

  /** The outcome of the POST is known, also for a form closed meanwhile. */
  private settle(open: OpenPerson) {
    if (this.unsettled === open) this.unsettled = null;
    open.attempt = null;
  }

  /**
   * What is stored may be of an older version of the form, so all of the
   * current one goes over it, with `null` in what is empty.
   */
  private adopt(open: OpenPerson, sent: Changes): Changes {
    const current = this.valuesOf(open);
    open.stored = this.people.find((person) => person.id === open.id)!.fields;
    open.changes = { ...current };
    // The API does not take an empty name.
    return { ...current, fullName: current.fullName ?? sent.fullName };
  }

  private async findCreated(open: OpenPerson, { known, names }: Attempt): Promise<boolean> {
    await this.reread();
    const created = this.people.find(
      ({ id, fields }) => !known.has(id) && fields.fullName !== null && names.has(fields.fullName),
    );
    if (!created) return false;
    open.id = created.id;
    this.settle(open);
    return true;
  }

  private async reread(): Promise<void> {
    this.people = (await getDossier()).pessoas;
    this.stale = true;
    this.emit();
  }

  /** Turns the error into what to correct. Its text is never shown. */
  private explain(open: OpenPerson, sent: Changes, error: unknown) {
    const status = statusOf(error);
    const current = this.valuesOf(open);
    const refuse = (field: keyof PersonFields, reason: "refused" | "conflict") => {
      // Typed over since: the refusal was of the older value.
      if (same(current[field], sent[field])) open.problems[field] ??= { reason };
    };
    if (status === 409 && sent.cpf && !isDossierLocked(error)) return refuse("cpf", "conflict");
    if (status === 400 && error instanceof Error) {
      // The messages of the API begin with the name of the field.
      const words = new Set(error.message.match(/\w+/g));
      const named = FIELDS.filter((field) => field in sent && words.has(field));
      named.forEach((field) => refuse(field, "refused"));
      if (named.length === 0) open.failure = "refused";
      return;
    }
    if (isUncertain(error)) Object.keys(sent).forEach((field) => open.uncertain.add(field));
    open.failure = status === 401 ? "unauthorized" : "unknown";
  }

  // --- Files ----------------------------------------------------------------

  /** Saves the person if needed, as a file needs someone to belong to, and sends. */
  upload = async (type: PersonFileType, file: File): Promise<void> => {
    const open = this.open;
    if (!open || open.sending.has(type)) return;
    open.files.delete(type);
    const problem = fileProblem(type, file);
    if (problem) return this.setUpload(open, type, { status: "error", problem });
    open.files.set(type, file);
    const issuedAt = type === ADDRESS_PROOF ? open.proofDate.value : null;
    const sending = this.send(open, type, file, issuedAt).then((wrong) => {
      open.sending.delete(type);
      if (!wrong) open.files.delete(type);
      this.setUpload(open, type, wrong && { status: "error", problem: wrong });
      this.report();
      return wrong === null;
    });
    open.sending.set(type, sending);
    this.setUpload(open, type, { status: "sending" });
    await sending;
  };

  /** Sends the same file again. */
  retryUpload = async (type: PersonFileType): Promise<void> => {
    const file = this.open?.files.get(type);
    if (file) await this.upload(type, file);
  };

  private async send(
    open: OpenPerson,
    type: PersonFileType,
    file: File,
    issuedAt: string | null,
  ): Promise<UploadProblem | null> {
    if (!(await this.save(open))) {
      if (open.failure === "unauthorized") return "expired";
      return open.failure === "unknown" ? "failed" : "person";
    }
    const kind = documentOfFile(type);
    // Another kind was chosen meanwhile: this file is of no use anymore.
    if (kind && open.stored.docType !== kind) return null;
    const personId = open.id!;
    try {
      const sent = await uploadPersonDocument(type, personId, file, issuedAt);
      this.put(personId, (person) => ({
        ...person,
        documents: [...person.documents.filter((item) => item.type !== type), { ...sent, type }],
      }));
      return null;
    } catch (error) {
      return problemOfStatus(error) ?? "failed";
    }
  }

  private setUpload(open: OpenPerson, type: PersonFileType, state: UploadState | null) {
    if (state) open.uploads.set(type, state);
    else open.uploads.delete(type);
    this.emit();
  }

  // --- List -----------------------------------------------------------------

  /** Resolves whether the person is out of the registration. */
  remove = async (id: string): Promise<boolean> => {
    try {
      await deletePerson(id);
    } catch (error) {
      if (statusOf(error) !== 404) {
        if (!isUncertain(error)) return false;
        // It may have been removed without telling.
        const read = await this.reread().then(
          () => true,
          () => false,
        );
        if (!read || this.people.some((person) => person.id === id)) return false;
      }
    }
    this.people = this.people.filter((person) => person.id !== id);
    if (this.open?.id === id) this.open = null;
    this.stale = true;
    this.emit();
    this.report();
    return true;
  };

  /** Only one person accepts the terms: choosing one leaves the others out. */
  chooseTerms = async (id: string): Promise<void> => {
    if (this.terms.saving) return;
    this.terms = { saving: id, failed: false };
    this.emit();
    let failed = false;
    try {
      await setTermsPerson(id);
      this.people = this.people.map((person) => ({ ...person, acceptsTerms: person.id === id }));
      this.stale = true;
    } catch (error) {
      failed = true;
      if (isUncertain(error)) {
        await this.reread().catch(() => {});
        failed = !this.people.find((person) => person.id === id)?.acceptsTerms;
      }
    }
    this.terms = { saving: null, failed };
    this.emit();
    this.report();
  };

  // --- State ----------------------------------------------------------------

  /** Changes one person of the list, or adds it. */
  private put(id: string, update: (person: Person) => Person) {
    const person = this.people.find((item) => item.id === id);
    const next = update(person ?? { id, fields: EMPTY, acceptsTerms: false, documents: [] });
    this.people = person
      ? this.people.map((item) => (item.id === id ? next : item))
      : [...this.people, next];
    this.stale = true;
    this.emit();
  }

  /** Tells, once for all that was stored, that the completeness is old. */
  private report() {
    if (!this.stale) return;
    this.stale = false;
    this.emit();
    this.onStored();
  }

  private valuesOf = (open: OpenPerson): PersonFields => ({ ...open.stored, ...open.changes });

  private isDirty(open: OpenPerson): boolean {
    const draft = { values: this.valuesOf(open), problems: open.problems };
    return Object.keys(open.changes).length > 0 || isMalformed(draft);
  }

  private toDraft(open: OpenPerson): PersonDraft {
    return {
      key: open.key,
      id: open.id,
      values: this.valuesOf(open),
      problems: { ...open.problems },
      nameMissing: open.nameMissing,
      part: open.part,
      dirty: this.isDirty(open),
      saving: open.running !== null,
      failure: open.failure,
      uploads: Object.fromEntries(open.uploads),
      proofDate: open.proofDate,
    };
  }

  private emit() {
    this.snapshot = this.compute();
    this.listeners.forEach((listener) => listener());
  }

  private compute(): PeopleSnapshot {
    const draft = this.open && this.toDraft(this.open);
    const sending = (this.open?.sending.size ?? 0) > 0;
    return {
      people: this.people,
      stale: this.stale,
      adding: this.adding,
      draft,
      terms: this.terms,
      unsaved: sending || this.terms.saving !== null || Boolean(draft?.dirty || draft?.saving),
    };
  }
}

export type PeopleActions = Pick<
  PeopleStore,
  | "add"
  | "edit"
  | "close"
  | "showPart"
  | "change"
  | "chooseDocument"
  | "dateProof"
  | "hold"
  | "finish"
  | "upload"
  | "retryUpload"
  | "remove"
  | "chooseTerms"
> & {
  /** The state right now, for whoever waited for something. */
  current: () => PeopleSnapshot;
};

export interface People extends PeopleSnapshot {
  actions: PeopleActions;
}

/**
 * The people step. Mount it above the steps, so that changing the step keeps
 * the person open. `initial` and `onStored` are read once, on mount; the second
 * is called after each thing saved.
 */
export function usePeople(initial: Person[], onStored: () => void): People {
  const [store] = useState(() => new PeopleStore(initial, onStored));
  const [actions] = useState<PeopleActions>(() => ({ ...store, current: store.getSnapshot }));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const { unsaved } = snapshot;

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  useEffect(() => () => store.leave(), [store]);

  return { ...snapshot, actions };
}
