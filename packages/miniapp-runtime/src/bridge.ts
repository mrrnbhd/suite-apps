import { Cause, Effect, Option, Schema, Semaphore } from "effect";

import type {
  DocumentsService,
  FileFilter,
  FileHandle,
  FilesService,
  ImportedFolder,
} from "./services.js";

/**
 * The part of a miniapp bridge every app shares.
 *
 * The three miniapp adapters differ in their document format, their projection and
 * their launch hook. Everything around that is the same: edits coalesce, a
 * boundary flushes, a picker writes an export, a notice explains a refusal, and
 * disposal removes the listeners. This module owns that half once.
 *
 * The app still owns its envelope. Canvas writes a `.canvas` JSON envelope,
 * Planner a `.planner` file and Budget a `.budget` snapshot; the helpers here
 * move bytes through the superapp's picker and never parse an app document.
 *
 * No superapp policy lives here. `MiniappBridgeSuperapp` names the same services a miniapp
 * already receives, and every call is scoped to the miniapp's own document store
 * or a person-consented file handle.
 */

const NOTICE_LIMIT = 20;

/** The part of `window.suite.info()` a miniapp relies on. */
export interface SuperappInfo {
  readonly platform?: string | undefined;
  readonly [key: string]: unknown;
}

/** The lifecycle surface a superapp may expose. */
export interface MiniappLifecycle {
  onFlush?(listener: () => void | Promise<void>): () => void;
  onSuspend?(listener: () => void | Promise<void>): () => void;
}

/**
 * The superapp services every miniapp adapter uses.
 *
 * `files` is optional so a superapp without the grant gives a sentence rather than a
 * crash. The document service is required to do anything at all; a method
 * called without it refuses with the sentence a person sees.
 */
export interface MiniappBridgeSuperapp {
  readonly documents?: DocumentsService | undefined;
  readonly files?: Partial<FilesService> | undefined;
  readonly info?: (() => Promise<SuperappInfo>) | undefined;
  readonly lifecycle?: MiniappLifecycle | undefined;
}

/** How a miniapp saves its current document. Called with the runtime's current value. */
export type MiniappWriter<Document> = (document: Document) => Promise<void>;

/** The app's public log hook. */
export type MiniappFail = (context: string, error: unknown) => void;

export interface MiniappBridgeOptions<Document> {
  /** Console and notice label, e.g. `Suite Canvas`. */
  readonly app: string;
  /** Person-facing object noun, e.g. `canvas`; used in shared sentences. */
  readonly noun: string;
  readonly superapp: MiniappBridgeSuperapp;
  /** Install superapp lifecycle and page boundaries. Defaults to true. */
  readonly boundaries?: boolean | undefined;
  /** Coalesce edits for this long. `0` writes only at an explicit boundary. */
  readonly debounceMs?: number | undefined;
  /** Install the DOM `visibilitychange` and `pagehide` boundaries. */
  readonly pageBoundaries?: boolean | undefined;
  /**
   * Keep a failed write as a value instead of rejecting `flush()`.
   *
   * Canvas reports a failure to the renderer through `flushDocument()`; Planner
   * and Budget let the boundary's rejection reach the caller. The difference is
   * the app's, so it is an option rather than a second scheduler.
   */
  readonly captureFailure?: boolean | undefined;
  /** Leave the document dirty after a failed write so the next boundary retries. */
  readonly retryOnFailure?: boolean | undefined;
  /** Log context for a debounced write that fails. */
  readonly scheduleFailure?: string | undefined;
  readonly write: MiniappWriter<Document>;
}

export interface MiniappBridge<Document> {
  notice(message: string): void;
  notices(): readonly string[];
  fail: MiniappFail;
  documents(): DocumentsService;
  files(): Partial<FilesService> | null;
  current(): Document | null;
  setCurrent(document: Document | null): void;
  /** Mark the current document changed and schedule the debounced write. */
  markDirty(): void;
  /** Write now, draining a write that is already in flight. */
  flush(): Promise<void>;
  /** Wait for a write that is already in flight without scheduling one. */
  settled(): Promise<void>;
  /** The last write failure, or null after a successful write. */
  failure(): string | null;
  recordFailure(error: unknown): void;
  clearFailure(): void;
  addCleanup(cleanup: () => void): void;
  dispose(): void;
}

interface BoundaryTarget {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  readonly visibilityState?: string | undefined;
}

/**
 * A picker refusal, so an adapter can choose between a throw and a notice.
 *
 * This class is the interop edge: a miniapp catches `MiniappFilePickerError` and branches on
 * `reason`, and every miniapp's bridge is `Promise`-shaped, so the exported signature does
 * not change here. The `Schema.TaggedError` form is what the internal helpers compute; the
 * adapter at the bottom of each helper turns it back into this throw, keeping `instanceof`
 * and the sentence the miniapp already shows. Migrating the miniapps to the tagged form is
 * their own slice.
 */
export class MiniappFilePickerError extends Error {
  constructor(
    message: string,
    readonly reason: "unavailable" | "failed",
  ) {
    super(message);
    this.name = "MiniappFilePickerError";
  }
}

/** The tagged form of a picker refusal, which the internals return. */
export class PickerUnavailable extends Schema.TaggedError<PickerUnavailable>()(
  "PickerUnavailable",
  {
    reason: Schema.Literals(["unavailable", "failed"]),
    message: Schema.String,
  },
) {}

/**
 * A document write the app asked to keep as a value.
 *
 * `flush()` can be configured to resolve rather than reject; the internals still fail with
 * this so the boundary has one place to decide which of the two the caller sees.
 */
export class WriteFailed extends Schema.TaggedError<WriteFailed>()("WriteFailed", {
  message: Schema.String,
  cause: Schema.Defect(),
}) {
  constructor(cause: unknown) {
    super({ message: describeError(cause), cause });
  }
}

/** No document is open, so a flush has nothing to write. */
export class NoDocumentOpen extends Schema.TaggedError<NoDocumentOpen>()("NoDocumentOpen", {
  message: Schema.String,
}) {}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * A name the superapp's file picker can show.
 *
 * Canvas keeps dots in a `.canvas` name; Planner and Budget strip them from the
 * budget title before appending the extension. The fallback is the app's.
 */
export function safeFileName(
  name: string,
  fallback: string,
  options: { readonly dots?: boolean | undefined } = {},
): string {
  const pattern = options.dots === false ? /[^\w-]+/gu : /[^\w.-]+/gu;
  // Collapse the punctuation, then trim dashes with indexes. `/^-+|-+$/` (and
  // even `/-+$/`) backtracks quadratically on a long run of dashes that does not
  // reach the end, and the name comes from a miniapp.
  const dashed = name.replace(pattern, "-");
  let start = 0;
  let end = dashed.length;
  while (start < end && dashed[start] === "-") start += 1;
  while (end > start && dashed[end - 1] === "-") end -= 1;
  const cleaned = dashed.slice(start, end);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function dateStamp(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Ask the superapp for its platform, falling back without turning it into an error.
 *
 * The `Promise` signature is the interop edge one miniapp build already calls. The Effect
 * core is `superappPlatformEffect`; the fallback is a success, and a failed read is logged
 * through `fail` rather than raised, because a missing platform word is not worth a dialog.
 */
export function superappPlatform(
  info: (() => Promise<SuperappInfo>) | undefined,
  fallback: string,
  fail: MiniappFail,
): Promise<string> {
  return Effect.runPromise(superappPlatformEffect(info, fallback, fail));
}

export function superappPlatformEffect(
  info: (() => Promise<SuperappInfo>) | undefined,
  fallback: string,
  fail: MiniappFail,
): Effect.Effect<string> {
  return Effect.gen(function* () {
    if (info === undefined) return fallback;
    const read = yield* Effect.tryPromise({
      try: () => info(),
      catch: (cause) => cause,
    }).pipe(Effect.result);
    if (read._tag === "Failure") {
      fail("could not read the superapp's platform", read.failure);
      return fallback;
    }
    // The superapp can resolve `undefined` despite the declared shape; a missing platform is
    // the documented fallback, not a defect.
    const platform = read.success?.platform;
    return typeof platform === "string" && platform.length > 0 ? platform : fallback;
  });
}

/**
 * Open a person-consented file and hand its handle to `use`.
 *
 * The handle is closed even when `use` throws. A cancelled picker answers
 * `null`; a superapp without the picker or a picker refusal rejects with a
 * `MiniappFilePickerError` carrying a sentence the adapter can show.
 *
 * This is the interop edge: the exported signature is `Promise`-returning because every
 * miniapp already awaits it. `withPickedFileEffect` is the core, and the adapter here keeps
 * the thrown class the miniapps catch.
 */
export function withPickedFile<T>(
  files: Partial<FilesService> | null,
  filters: readonly FileFilter[],
  missing: string,
  fail: MiniappFail,
  use: (handle: FileHandle) => Promise<T>,
): Promise<T | null> {
  return pickerEdge(
    withPickedFileEffect(files, filters, missing, fail, (handle) =>
      Effect.tryPromise({ try: () => use(handle), catch: (cause) => cause }),
    ),
  );
}

/**
 * Run a picker helper, turning the internal refusal back into the class a miniapp catches.
 *
 * This `.catch` is the interop edge itself: the Effect core reports a `PickerUnavailable`, and
 * the one line here rebuilds the `MiniappFilePickerError` every miniapp already branches on.
 * The `throw` is the rejected promise a caller's `try`/`await` sees, not a synchronous throw.
 */
function pickerEdge<T>(effect: Effect.Effect<T, unknown>): Promise<T> {
  return Effect.runPromise(effect).then(undefined, (error: unknown) => {
    const refusal = error instanceof PickerUnavailable ? edgeOf(error) : error;
    return Promise.reject(refusal);
  });
}

/** The thrown class a miniapp catches, rebuilt at the edge from the tagged refusal. */
function edgeOf(error: PickerUnavailable): MiniappFilePickerError {
  return new MiniappFilePickerError(error.message, error.reason);
}

export function withPickedFileEffect<T, E>(
  files: Partial<FilesService> | null,
  filters: readonly FileFilter[],
  missing: string,
  fail: MiniappFail,
  use: (handle: FileHandle) => Effect.Effect<T, E>,
): Effect.Effect<T | null, PickerUnavailable | E> {
  const pickOpen = files?.pickOpen;
  if (files === null || typeof pickOpen !== "function") {
    return Effect.fail(new PickerUnavailable({ reason: "unavailable", message: missing }));
  }

  return Effect.gen(function* () {
    const handle = yield* Effect.tryPromise({
      try: () => pickOpen.call(files, filters),
      catch: (cause) =>
        new PickerUnavailable({
          reason: "failed",
          message: `The file picker could not open: ${describeError(cause)}`,
        }),
    });
    if (handle === null) return null;

    return yield* use(handle).pipe(Effect.ensuring(closeHandle(handle, fail, "the import")));
  });
}

/** Close a handle after `use`, without letting a close failure replace the reader's answer. */
function closeHandle(handle: FileHandle, fail: MiniappFail, context: string): Effect.Effect<void> {
  return Effect.tryPromise({
    try: () => handle.close(),
    catch: (cause) => cause,
  }).pipe(
    // A close failure is a log line, never the reader's answer: the bytes, or the reader's
    // own refusal, already reached the caller and must not be replaced by a cleanup failure.
    Effect.catchCause((cause) => {
      // Log the close error itself when it is a typed failure, not the `Cause` wrapper.
      const said = Cause.findErrorOption(cause);
      const error = Option.isSome(said) ? said.value : cause;
      return Effect.sync(() => fail(`could not close ${context}`, error));
    }),
    Effect.asVoid,
  );
}

/** Ask for a destination and hand its handle to `use`, closing it afterwards. */
export function withSaveFile<T>(
  files: Partial<FilesService> | null,
  suggestedName: string,
  missing: string,
  fail: MiniappFail,
  use: (handle: FileHandle) => Promise<T>,
): Promise<T | null> {
  return pickerEdge(
    withSaveFileEffect(files, suggestedName, missing, fail, (handle) =>
      Effect.tryPromise({ try: () => use(handle), catch: (cause) => cause }),
    ),
  );
}

export function withSaveFileEffect<T, E>(
  files: Partial<FilesService> | null,
  suggestedName: string,
  missing: string,
  fail: MiniappFail,
  use: (handle: FileHandle) => Effect.Effect<T, E>,
): Effect.Effect<T | null, PickerUnavailable | E> {
  const pickSave = files?.pickSave;
  if (files === null || typeof pickSave !== "function") {
    return Effect.fail(new PickerUnavailable({ reason: "unavailable", message: missing }));
  }

  return Effect.gen(function* () {
    const handle = yield* Effect.tryPromise({
      try: () => pickSave.call(files, suggestedName),
      catch: (cause) =>
        new PickerUnavailable({
          reason: "failed",
          message: `The file picker could not open: ${describeError(cause)}`,
        }),
    });
    if (handle === null) return null;

    return yield* use(handle).pipe(Effect.ensuring(closeHandle(handle, fail, "the export")));
  });
}

/** Write UTF-8 text, using the app's sentence when the write fails. */
export function writeTextToHandle(
  handle: FileHandle,
  text: string,
  writeFailure: string,
): Promise<void> {
  return Effect.runPromise(writeTextToHandleEffect(handle, text, writeFailure));
}

export function writeTextToHandleEffect(
  handle: FileHandle,
  text: string,
  writeFailure: string,
): Effect.Effect<void, WriteFailed> {
  return Effect.tryPromise({
    try: () => handle.write(new TextEncoder().encode(text)),
    catch: (cause) => new WriteFailed(new WriteCause(`${writeFailure}: ${describeError(cause)}`)),
  });
}

/** The message a `WriteFailed` should carry, kept inside the cause so the tag stays clean. */
class WriteCause extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WriteCause";
  }
}

/** Copy a person-chosen folder into the miniapp's own root. */
export function pickFolder(
  files: Partial<FilesService> | null,
  missing: string,
): Promise<ImportedFolder | null> {
  return Effect.runPromise(pickFolderEffect(files, missing));
}

export function pickFolderEffect(
  files: Partial<FilesService> | null,
  missing: string,
): Effect.Effect<ImportedFolder | null, FeatureRefusal> {
  const importFolder = files?.importFolder;
  if (files === null || typeof importFolder !== "function") {
    return Effect.fail(new FeatureRefusal({ message: missing }));
  }
  return Effect.tryPromise({
    try: () => importFolder.call(files),
    catch: (cause) => new FeatureRefusal({ message: describeError(cause) }),
  });
}

/** A surface the superapp does not serve, at the bridge's own sentence. */
export class FeatureRefusal extends Schema.TaggedError<FeatureRefusal>()("FeatureRefusal", {
  message: Schema.String,
}) {}

export interface MiniappEmitter<T> {
  add(listener: (value: T) => void): () => void;
  emit(value: T, fail: MiniappFail, context: string): void;
  clear(): void;
}

/** A tiny listener set whose one failure never stops the other listeners. */
export function createEmitter<T>(): MiniappEmitter<T> {
  const listeners = new Set<(value: T) => void>();
  return {
    add(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(value, fail, context) {
      for (const listener of [...listeners]) {
        // A listener that throws is a bug in that listener; the others still hear the event.
        // `Effect.try` keeps the throw inside this one call instead of ending the loop.
        const ran = Effect.runSync(
          Effect.try({ try: () => listener(value), catch: (cause) => cause }).pipe(
            Effect.match({ onFailure: (cause) => cause, onSuccess: () => null }),
          ),
        );
        if (ran !== null) fail(context, ran);
      }
    },
    clear() {
      listeners.clear();
    },
  };
}

/**
 * The bridge itself.
 *
 * `flush` and `settled` are `Promise`-returning because every miniapp adapter awaits them;
 * `flushEffect` and `settleEffect` are the core the boundaries use. A one-permit semaphore,
 * not a promise chain, is what serialises writes: a second boundary waits for the write in
 * flight and then takes its own turn, so a successor never re-runs a predecessor.
 */
export function createMiniappBridge<Document>(
  options: MiniappBridgeOptions<Document>,
): MiniappBridge<Document> & MiniappBridgeCore {
  const { app, superapp, noun } = options;
  const debounceMs = options.debounceMs ?? 0;
  const captureFailure = options.captureFailure ?? false;
  const retryOnFailure = options.retryOnFailure ?? true;

  let currentDocument: Document | null = null;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let saveFailure: string | null = null;
  const noticeLog: string[] = [];
  const cleanups: Array<() => void> = [];

  function notice(message: string): void {
    console.warn(`${app} miniapp: ${message}`);
    noticeLog.push(message);
    if (noticeLog.length > NOTICE_LIMIT) noticeLog.shift();
  }

  function fail(context: string, error: unknown): void {
    console.error(`${app} miniapp: ${context}`, error);
  }

  /**
   * The documents service, or the sentence that says there is none.
   *
   * This is the one synchronous refusal in the module, and it is deliberate: a miniapp calls
   * `runtime.documents().list()` with no `await` before the call, so a promise that refused
   * here would hand the next line an undefined. The service a superapp does serve still
   * refuses through rejected promises; only the absent-service case guards the call site.
   */
  function documents(): DocumentsService {
    if (superapp.documents === undefined) {
      throw new DocumentsUnavailable(
        `This superapp does not provide the documents service, so ${app} cannot open a ${noun}.`,
      );
    }
    return superapp.documents;
  }

  function files(): Partial<FilesService> | null {
    return superapp.files ?? null;
  }

  function cancelTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function recordFailure(error: unknown): void {
    saveFailure = describeError(error);
  }

  function clearFailure(): void {
    saveFailure = null;
  }

  function markDirty(): void {
    dirty = true;
    if (debounceMs <= 0) return;
    cancelTimer();
    timer = setTimeout(() => {
      timer = null;
      // A debounced write has no caller to reject to, so its failure is the app's log line.
      flush().then(undefined, (error: unknown) =>
        fail(options.scheduleFailure ?? `could not save the ${noun}`, error),
      );
    }, debounceMs);
  }

  /**
   * One write at a time, as a permit.
   *
   * A semaphore is a fact about what is running now, not a replayable promise chain: a second
   * boundary waits for the write in flight and then takes its own turn, instead of re-running
   * a predecessor's work. A failed write releases its permit, so it refuses only its own
   * caller and the next boundary retries.
   */
  const writes = Semaphore.makeUnsafe(1);

  /**
   * One write, as an Effect.
   *
   * `options.write` returns a promise the app owns; this wraps it once. A failure records the
   * sentence, leaves the document dirty when the app asked to retry, and stays on the error
   * track so the caller decides whether that is a rejection or a value.
   */
  const writeOnce = (target: Document): Effect.Effect<void, WriteFailed> =>
    Effect.suspend(() =>
      Effect.tryPromise({
        try: () => options.write(target),
        catch: (cause) => new WriteFailed(cause),
      }),
    ).pipe(
      Effect.tapError((error) =>
        Effect.sync(() => {
          recordFailure(error);
          if (retryOnFailure) dirty = true;
        }),
      ),
      Effect.tap(() => Effect.sync(clearFailure)),
    );

  const flushEffect: Effect.Effect<void, WriteFailed | NoDocumentOpen> = Effect.suspend(() =>
    Effect.gen(function* () {
      cancelTimer();
      for (;;) {
        // The permit is taken for one write. While another boundary holds it this waits, and
        // then looks again, because this caller's own markDirty may have arrived meanwhile.
        const wrote = yield* writes.withPermits(1)(
          Effect.gen(function* () {
            cancelTimer();
            if (!dirty) return false;

            const target = currentDocument;
            dirty = false;
            if (target === null) {
              const empty = new NoDocumentOpen({ message: `No ${noun} is open.` });
              recordFailure(empty);
              return yield* empty;
            }

            yield* writeOnce(target);
            return true;
          }),
        );
        if (!wrote) return;
      }
    }),
  ).pipe(
    // The app decides whether a boundary failure is a rejection or a value. Canvas reports it
    // through `failure()`; Planner and Budget let it reach the caller. `writeOnce` and the
    // missing-document branch both record the sentence, so this only has to swallow the
    // rejection when the app asked to keep the failure as a value.
    Effect.catchIf(
      () => captureFailure,
      () => Effect.void,
    ),
  );

  const settleEffect = (): Effect.Effect<void> =>
    // Taking the permit and giving it straight back is exactly "wait for the write in flight".
    writes.withPermits(1)(Effect.void);

  function flush(): Promise<void> {
    return Effect.runPromise(flushEffect);
  }

  function settled(): Promise<void> {
    return Effect.runPromise(settleEffect());
  }

  function flushBoundary(context: string): Promise<void> {
    return Effect.runPromise(
      flushEffect.pipe(
        Effect.catchTag(["WriteFailed", "NoDocumentOpen"], (error) =>
          Effect.sync(() => fail(context, error)),
        ),
      ),
    );
  }

  function addCleanup(cleanup: () => void): void {
    cleanups.push(cleanup);
  }

  function installBoundaries(): void {
    if (options.boundaries === false) return;

    if (options.pageBoundaries === true) {
      const targetDocument = (globalThis as { document?: BoundaryTarget }).document;
      if (targetDocument !== undefined) {
        const onVisibility = (): void => {
          if (targetDocument.visibilityState !== "hidden") return;
          void flushBoundary("flush on hide");
        };
        targetDocument.addEventListener("visibilitychange", onVisibility);
        addCleanup(() => targetDocument.removeEventListener("visibilitychange", onVisibility));
      }

      const targetWindow = (globalThis as { window?: BoundaryTarget }).window;
      if (targetWindow !== undefined) {
        const onPageHide = (): void => {
          void flushBoundary("flush on page hide");
        };
        targetWindow.addEventListener("pagehide", onPageHide);
        addCleanup(() => targetWindow.removeEventListener("pagehide", onPageHide));
      }
    }

    const lifecycle = superapp.lifecycle;
    if (lifecycle?.onFlush !== undefined) {
      addCleanup(lifecycle.onFlush(() => flushBoundary("flush")));
    }
    if (lifecycle?.onSuspend !== undefined) {
      addCleanup(lifecycle.onSuspend(() => flushBoundary("flush on suspend")));
    }
  }

  installBoundaries();

  const bridge: MiniappBridge<Document> & MiniappBridgeCore = {
    notice,
    notices: () => [...noticeLog],
    fail,
    documents,
    files,
    current: () => currentDocument,
    setCurrent(document) {
      currentDocument = document;
    },
    markDirty,
    flush,
    settled,
    failure: () => saveFailure,
    recordFailure,
    clearFailure,
    addCleanup,
    dispose() {
      cancelTimer();
      for (const cleanup of cleanups.splice(0)) {
        // A boundary listener that throws on removal is one listener's bug; the rest still
        // have to come off.
        const removed = Effect.runSync(
          Effect.try({ try: () => cleanup(), catch: (cause) => cause }).pipe(
            Effect.match({ onFailure: (cause) => cause, onSuccess: () => null }),
          ),
        );
        if (removed !== null) fail("a boundary listener could not be removed", removed);
      }
    },
    flushEffect,
    settleEffect,
  };

  return bridge;
}

/** A superapp without the documents service, in the sentence a person reads. */
class DocumentsUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentsUnavailable";
  }
}

/** The Effect form of the two awaitable methods, for a boundary that composes. */
export interface MiniappBridgeCore {
  flushEffect: Effect.Effect<void, WriteFailed | NoDocumentOpen>;
  settleEffect(): Effect.Effect<void>;
}
