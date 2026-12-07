import { rename, writeFile } from "node:fs/promises";

import { Effect } from "effect";

import { DocumentStoreError, type DocumentStoreOperation } from "../errors.js";

/**
 * The authoritative document in the main process.
 *
 * Planner and Budget write one Loro document to one file with the same mechanics: a debounced
 * save, a temp file renamed over the old one, a previous copy kept before the overwrite, and a
 * promise chain that lets a transient failure end without stopping later saves. The app supplies
 * the path, the serializer and its backup policy; the file format, directory and schema stay with
 * the app.
 *
 * The write is an Effect with `DocumentStoreError` on the error track; `flush`, `close` and
 * `exportTo` are the `Promise` edges the two apps already await. A failure is recorded in
 * `lastError` and does not stop later saves, which is the contract both apps were written to.
 */
export interface StoredDocument<Snapshot> {
  snapshot(): Uint8Array;
  applyUpdate(update: Uint8Array): void;
  getSnapshot(): Snapshot;
}

export interface MainDocumentStoreOptions<Doc extends StoredDocument<Snapshot>, Snapshot> {
  readonly doc: Doc;
  /** The file the store owns. */
  readonly path: string;
  /** Produces the exact bytes the app's file format defines for this document. */
  readonly serialize: (doc: Doc) => string;
  /** The temp file the rename replaces `path` with. Defaults to `${path}.tmp`. */
  readonly tempPath?: string;
  /** Runs before the temp file is written, for an app that creates the directory each save. */
  readonly prepareDirectory?: (path: string) => Promise<void>;
  /**
   * Keeps the previous copy. Planner copies the file to one rolling backup beside it; Budget keeps
   * its own previous/daily backups. The store calls this before the rename, so the copy is the
   * file that was there, never the one being written.
   */
  readonly backup?: (path: string) => Promise<void>;
  /**
   * Where the backup runs. Planner writes the temp file first and then copies the old file;
   * Budget copies first. Defaults to `"after-temp"`.
   */
  readonly backupOrder?: "before-temp" | "after-temp";
  /** Milliseconds an edit waits before it is written. Defaults to 400. */
  readonly debounceMs?: number;
  /** Logs a failed write. The app names its own document in the sentence. */
  readonly logWriteError?: (error: unknown) => void;
}

export class MainDocumentStore<Doc extends StoredDocument<Snapshot>, Snapshot> {
  readonly #serialize: (doc: Doc) => string;
  readonly #path: string;
  readonly #tempPath: string;
  readonly #prepareDirectory: ((path: string) => Promise<void>) | undefined;
  readonly #backup: ((path: string) => Promise<void>) | undefined;
  readonly #backupOrder: "before-temp" | "after-temp";
  readonly #debounceMs: number;
  readonly #logWriteError: ((error: unknown) => void) | undefined;
  #doc: Doc;
  #saveTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The last write's failure, kept whole.
   *
   * `settled` hands this value back rather than rebuilding it from the message: the operation
   * that failed and the rejection under it are what a caller needs, and a message string has
   * neither.
   */
  #failure: DocumentStoreError | null = null;
  /**
   * The write chain: every writer, promise or Effect, appends to this one promise.
   *
   * Two boundaries asking at once get one after the other, and the second still sees the
   * newest document. `flush` and `writeEffect` both append through `#append`, so neither path
   * can interleave with the other. A failed write ends its own link and the chain stays alive,
   * which is the contract both apps were written to: a transient failure must not stop every
   * later save.
   *
   * A promise chain rather than a `Semaphore`: a semaphore hands its permit to a waiting fiber
   * on a scheduled turn, and a caller under fake timers (these tests, and any host that drives
   * the clock) would wait for a turn that never comes. The chain here is microtask-only.
   */
  #writing: Promise<void> = Promise.resolve();

  constructor(options: MainDocumentStoreOptions<Doc, Snapshot>) {
    this.#doc = options.doc;
    this.#path = options.path;
    this.#tempPath = options.tempPath ?? `${options.path}.tmp`;
    this.#serialize = options.serialize;
    this.#prepareDirectory = options.prepareDirectory;
    this.#backup = options.backup;
    this.#backupOrder = options.backupOrder ?? "after-temp";
    this.#debounceMs = options.debounceMs ?? 400;
    this.#logWriteError = options.logWriteError;
  }

  get document(): Doc {
    return this.#doc;
  }

  get path(): string {
    return this.#path;
  }

  /** The last write's message, or null after a successful write. */
  get lastError(): string | null {
    return this.#failure?.message ?? null;
  }

  snapshot(): Uint8Array {
    return this.#doc.snapshot();
  }

  getSnapshot(): Snapshot {
    return this.#doc.getSnapshot();
  }

  commit(update: Uint8Array): void {
    this.#doc.applyUpdate(update);
    this.scheduleSave();
  }

  /** Runs a main-process mutation and schedules the write that follows it. */
  mutate<T>(mutation: (doc: Doc) => T): T {
    const result = mutation(this.#doc);
    this.scheduleSave();
    return result;
  }

  scheduleSave(): void {
    if (this.#saveTimer) clearTimeout(this.#saveTimer);
    this.#saveTimer = setTimeout(() => {
      this.#saveTimer = null;
      void this.flush();
    }, this.#debounceMs);
  }

  /**
   * Write now; a failure is recorded in `lastError` and does not reject `close`.
   *
   * `flush` resolves once the write has *attempted*, which is what both apps depend on: a
   * transient failure must not stop every later save, and neither app wraps `flush` in a
   * `catch`. `settled` is where a failure surfaces, and `writeEffect` is where it is on the
   * caller's own error track.
   */
  flush(): Promise<void> {
    // The failure is recorded on the chain; `flush` resolves once the attempt happened, and
    // `settled` / `writeEffect` are where a caller sees that it failed.
    return this.#append().then(
      () => undefined,
      () => undefined,
    );
  }

  /** The write as an Effect, for a caller that wants the failure on its own track. */
  writeEffect(): Effect.Effect<void, DocumentStoreError> {
    // The same chain `flush` uses, so an Effect caller and a promise caller cannot write at
    // once; the Effect is only how this caller sees the outcome.
    //
    // `tryPromise` rather than `promise`: the chain's link rejects with a `DocumentStoreError`,
    // and `Effect.promise` would turn that rejection into a defect — a Die with an empty error
    // channel. `suspend` keeps the chain from starting until the Effect runs, so building it is
    // still free.
    return Effect.suspend(() =>
      Effect.tryPromise({
        try: () => this.#append(),
        catch: (cause) =>
          cause instanceof DocumentStoreError ? cause : new DocumentStoreError("write", cause),
      }),
    );
  }

  /**
   * Wait for the write already in flight, without starting one.
   *
   * A write that failed is not settled: the `DocumentStoreError` it failed with is the last
   * thing that happened, so `settled` rejects with that same value. A caller that only wanted
   * durability must not be told the document reached disk when it did not.
   */
  settled(): Promise<void> {
    return this.#writing.then(() => this.#rejectIfFailed());
  }

  exportTo(target: string): Promise<void> {
    return Effect.runPromise(
      Effect.tryPromise({
        try: () => writeFile(target, this.#serialize(this.#doc), "utf8"),
        catch: (cause) => new DocumentStoreError("export", cause),
      }),
    );
  }

  /** Flushes the last debounced save. Main calls this before a window or the app quits. */
  close(): Promise<void> {
    return this.flush();
  }

  /** Swaps the authority after an import; the caller writes it with `flush`. */
  protected replaceDocument(doc: Doc): void {
    this.#doc = doc;
  }

  /**
   * Append one write to the chain and return its own link.
   *
   * The write starts only after the previous link settles, so two callers take turns. The
   * failure is recorded here once, and the link rejects so `writeEffect` and `settled` can
   * report it; `flush` swallows the rejection because its contract is "the attempt happened".
   */
  #append(): Promise<void> {
    if (this.#saveTimer) {
      clearTimeout(this.#saveTimer);
      this.#saveTimer = null;
    }
    // Each link starts after the previous one settles, whether it failed or not, so one bad
    // write cannot strand later ones.
    const previous = this.#writing;
    const link = previous.then(
      () => this.#run(),
      () => this.#run(),
    );
    this.#writing = link.then(
      () => undefined,
      () => undefined,
    );
    return link;
  }

  /** One write, recording its outcome for `lastError` and `settled`. */
  #run(): Promise<void> {
    return Effect.runPromise(this.#write()).then(
      () => {
        this.#failure = null;
      },
      (error: DocumentStoreError) => {
        this.#failure = error;
        this.#logWriteError?.(error);
        return Promise.reject(error);
      },
    );
  }

  /** Reject with the failure the last write recorded, so a writer is never told it settled. */
  #rejectIfFailed(): Promise<void> {
    const failure = this.#failure;
    return failure === null ? Promise.resolve() : Promise.reject(failure);
  }

  #write(): Effect.Effect<void, DocumentStoreError> {
    return Effect.gen({ self: this }, function* (this: MainDocumentStore<Doc, Snapshot>) {
      const contents = yield* attempt("serialize", () =>
        Promise.resolve().then(() => this.#serialize(this.#doc)),
      );
      yield* this.#prepare(contents);
    });
  }

  #prepare(contents: string): Effect.Effect<void, DocumentStoreError> {
    return Effect.gen({ self: this }, function* (this: MainDocumentStore<Doc, Snapshot>) {
      const prepare = this.#prepareDirectory;
      const backup = this.#backup;
      if (prepare !== undefined) {
        yield* attempt("prepare", () => prepare(this.#path));
      }
      if (this.#backupOrder === "before-temp" && backup !== undefined) {
        yield* attempt("backup", () => backup(this.#path));
      }
      yield* attempt("write", () => writeFile(this.#tempPath, contents, "utf8"));
      if (this.#backupOrder === "after-temp" && backup !== undefined) {
        yield* attempt("backup", () => backup(this.#path));
      }
      yield* attempt("rename", () => rename(this.#tempPath, this.#path));
    });
  }
}

/** One promise call, with its rejection in the typed channel. */
function attempt<A>(
  operation: DocumentStoreOperation,
  run: () => Promise<A>,
): Effect.Effect<A, DocumentStoreError> {
  return Effect.tryPromise({
    try: run,
    catch: (cause) => new DocumentStoreError(operation, cause),
  });
}
