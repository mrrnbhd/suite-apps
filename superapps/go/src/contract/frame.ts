/**
 * The wire between the shell and a miniapp that renders in its own document.
 *
 * An `isolated` miniapp runs in an iframe: its own document, its own CSS scope, its own React.
 * It cannot call `ModuleSuperapp` directly — the shell's objects are in another realm — so the same
 * surface goes over `postMessage`, one request at a time.
 *
 * The shape is deliberately the *same* `ModuleSuperapp` vocabulary. A domain calls
 * `superapp.documents.save(...)` in either mode and does not know which one it is in; that is what
 * keeps a miniapp portable between them and what stops the contract from growing a second dialect.
 */
import type {
  ColorScheme,
  DocumentSummary,
  FileEntry,
  FileFilter,
  ThemeDensity,
} from "./superapp.js";

export const FRAME_PROTOCOL = "suite.frame.v1";

/**
 * The largest document payload the frame bridge will carry in one message.
 *
 * A snapshot is moved as bytes now, not as a string, and a bound is what keeps
 * one miniapp from asking the shell to allocate an unbounded buffer. 64 MiB is
 * generous for a phone document and small enough that a refusal is cheap.
 */
export const MAX_FRAME_BYTES = 64 * 1024 * 1024;

/** What a miniapp may ask the shell for. One name per `ModuleSuperapp` operation it needs. */
export type FrameRequest =
  | { readonly method: "ready" }
  | { readonly method: "theme" }
  /**
   * `moduleId` narrows the answer to one domain's documents.
   *
   * It has to travel, because a miniapp cannot ask the shell's `DocumentStore` directly and the shell
   * must not guess: a miniapp that asked for its own documents and received every domain's would be
   * one `list()[0]` away from opening somebody else's file. Omitted means the recents query, which
   * is the same thing it means inside the shell.
   */
  | { readonly method: "documents.list"; readonly moduleId?: string }
  | { readonly method: "documents.create"; readonly name: string }
  | { readonly method: "documents.open"; readonly id: string }
  /**
   * The document bytes travel in `FrameEnvelope.bytes` as a `Uint8Array`, not in
   * a base64 `payload` (#149). `payload` is still how non-document file bytes
   * cross the bridge; a document must not become a string on the way.
   */
  | { readonly method: "documents.save"; readonly id: string; readonly title?: string }
  | { readonly method: "documents.remove"; readonly id: string }
  /** The public half of the miniapp's derived identity (S4.7). */
  | { readonly method: "identity.miniapp" }
  /**
   * Sign the miniapp's own data. `purpose` is checked by the superapp before Ed25519:
   * a relay frame, a role record or a membership change is refused.
   */
  | { readonly method: "identity.sign"; readonly purpose: string }
  /**
   * The context this frame was opened with.
   *
   * A miniapp cannot parse a launch out of its own URL: the shell stores the
   * context per tab and answers here. `launcher` is the honest answer when the
   * shell made no choice.
   */
  | { readonly method: "launch" }
  | { readonly method: "storage.get"; readonly key: string }
  | { readonly method: "storage.set"; readonly key: string; readonly value: string }
  | { readonly method: "storage.delete"; readonly key: string }
  | { readonly method: "storage.keys" }
  | { readonly method: "recents.list" }
  | { readonly method: "recents.remember"; readonly documentId: string; readonly title: string }
  | { readonly method: "recents.forget"; readonly documentId: string }
  | { readonly method: "notifications.permission" }
  | { readonly method: "notifications.request" }
  | {
      readonly method: "notifications.schedule";
      readonly id: string;
      readonly title: string;
      readonly at: number;
    }
  | { readonly method: "notifications.cancel"; readonly id: string }
  | { readonly method: "notifications.cancelAll" }
  /**
   * The miniapp's own files.
   *
   * Every path is relative, slash-separated and names a location inside the
   * miniapp's own root. Nothing on this wire carries a root: the superapp resolves the
   * sender's frame to a miniapp identity and picks the store. An absolute path or a
   * climb is refused by the shared path rule before the filesystem is touched.
   */
  | { readonly method: "files.list"; readonly path?: string }
  | { readonly method: "files.stat"; readonly path: string }
  | { readonly method: "files.mkdir"; readonly path: string }
  | { readonly method: "files.read"; readonly path: string; readonly maxBytes?: number }
  /** `payload` carries the bytes as base64. */
  | {
      readonly method: "files.write";
      readonly path: string;
      readonly atomic?: boolean;
      readonly expectedMtimeMs?: number;
    }
  | { readonly method: "files.rename"; readonly from: string; readonly to: string }
  | { readonly method: "files.remove"; readonly path: string; readonly recursive?: boolean }
  | { readonly method: "files.backup"; readonly path: string }
  /**
   * A superapp-issued lock token. The miniapp never sees the token; the frame client
   * turns it into a `FileLock` whose `release` sends `files.unlock`.
   */
  | { readonly method: "files.lock"; readonly path: string }
  | { readonly method: "files.unlock"; readonly token: string }
  /**
   * The person-consented surface. The miniapp asks; the platform picker and share
   * sheet answer. No path crosses either way.
   */
  | { readonly method: "files.pickOpen"; readonly filters: readonly FileFilter[] }
  /**
   * Ask for a destination.
   *
   * A phone has no desktop save dialog. The superapp answers with a write token that
   * lands in the app's own documents directory, so a miniapp's save path is real
   * even where no picker exists. A superapp with no destination at all answers
   * `null`, which the miniapp reports as a cancelled export rather than a silent
   * write somewhere nobody can find.
   */
  | { readonly method: "files.pickSave"; readonly suggestedName: string }
  /** `payload` carries the bytes as base64; `token` came from `files.pickSave`. */
  | { readonly method: "files.writeSave"; readonly token: string }
  /** Copy a picked file into the miniapp's own root. `token` came from `files.pickOpen`. */
  | { readonly method: "files.importFile"; readonly token: string; readonly name?: string }
  /**
   * Ask the person for a folder and copy it under the miniapp's own root.
   *
   * The source path never crosses. The superapp owns the picker and the copy rules;
   * a superapp without one refuses in a sentence.
   */
  | { readonly method: "files.importFolder"; readonly destination?: string }
  /** Release a pick or save token. The bytes and the name go with it. */
  | { readonly method: "files.closeHandle"; readonly token: string }
  /** `payload` carries the bytes as base64. */
  | { readonly method: "files.exportFile"; readonly name: string; readonly mimeType: string }
  /** `payload` carries the bytes as base64. */
  | { readonly method: "files.share"; readonly name: string; readonly mimeType: string }
  /**
   * Rename the tab's title.
   *
   * The shell owns the header; a miniapp may name itself, but not take over
   * navigation. A superapp with no chrome to rename refuses rather than ignoring it.
   */
  | { readonly method: "miniapp.setTitle"; readonly title: string }
  /** Open an http(s) link outside the miniapp. Gated on the `network` capability. */
  | { readonly method: "miniapp.openExternal"; readonly url: string };

export interface FrameEnvelope {
  readonly protocol: typeof FRAME_PROTOCOL;
  readonly id: number;
  readonly request: FrameRequest;
  /** File bytes, still base64: a file format decision, not a document path. */
  readonly payload?: string;
  /**
   * Document and identity bytes, structured-cloned as a `Uint8Array`.
   *
   * Bounded by `MAX_FRAME_BYTES` on both sides. A miniapp built before #149 sends
   * `payload` for `documents.save`; the shell refuses it with a sentence rather
   * than mis-parsing a string as bytes.
   */
  readonly bytes?: Uint8Array;
}

/**
 * The answer body, before the envelope is attached.
 *
 * Declared separately because `Omit` over a discriminated union collapses to the keys both
 * branches share — which silently drops `value` and `message` and leaves every reply branch
 * unassignable.
 */
export type FrameAnswer =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly message: string };

export type FrameReply = FrameAnswer & {
  readonly protocol: typeof FRAME_PROTOCOL;
  readonly id: number;
};

/**
 * A control message the shell sends *into* a miniapp.
 *
 * `flush` is the only one, and it is deliberately not part of `FrameRequest`: that union is what a
 * miniapp may ask the shell for, and a miniapp asking the shell to save its own document is not a
 * capability the contract grants. The shell owns the lifecycle boundary (leaving, backgrounding,
 * closing), so it is the side that says "write what you have now".
 *
 * `id` is negative for controls. The miniapp's own requests count up from 1, so a reply to a control
 * cannot be mistaken for a reply to a request when both are in flight.
 */
export interface FrameControl {
  readonly protocol: typeof FRAME_PROTOCOL;
  readonly id: number;
  readonly control: "flush";
}

export function isFrameControl(value: unknown): value is FrameControl {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.protocol === FRAME_PROTOCOL &&
    typeof candidate.id === "number" &&
    candidate.control === "flush"
  );
}

export interface FrameTheme {
  readonly scheme: ColorScheme;
  readonly density: ThemeDensity;
  readonly variables: Readonly<Record<string, string>>;
}

/** What `documents.list` and `documents.open` answer with. `bytes` is the document itself. */
export interface FrameDocument extends DocumentSummary {
  readonly bytes?: Uint8Array;
}

/**
 * A file the person chose, plus the token that names it on this frame.
 *
 * `bytes` is carried so a miniapp can read a small file without a second round
 * trip; the token is what `files.importFile` spends. The token is per frame and
 * per pick, so a copy of it in another tab names nothing.
 */
export interface FramePickedFile {
  readonly token: string;
  readonly name: string;
  readonly mimeType: string;
  /** Base64, the file-format decision already used by `files.read` and `files.write`. */
  readonly bytes: string;
}

/** What `files.importFolder` leaves in the miniapp's own root. */
export interface FrameImportedFolder {
  /** Relative, slash-separated directory inside the miniapp root. */
  readonly path: string;
  /** Every copied file, with paths relative to the miniapp root. */
  readonly entries: readonly FileEntry[];
}

/** Whether an envelope's byte payload is the shape and size the bridge accepts. */
export function isWithinFrameBytes(bytes: Uint8Array): boolean {
  return bytes.byteLength <= MAX_FRAME_BYTES;
}

/**
 * Is this message from the frame protocol at all?
 *
 * Checked before anything else touches a message: a page receives messages from anything that
 * holds a reference to it, and reading `request.method` off a stranger is how a typo becomes a
 * crash in a domain's mount.
 */
export function isFrameEnvelope(value: unknown): value is FrameEnvelope {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.protocol !== FRAME_PROTOCOL) return false;
  if (typeof candidate.id !== "number") return false;
  if (typeof candidate.request !== "object" || candidate.request === null) return false;
  const request = candidate.request as Record<string, unknown>;
  return typeof request.method === "string";
}

export function isFrameReply(value: unknown): value is FrameReply {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.protocol === FRAME_PROTOCOL &&
    typeof candidate.id === "number" &&
    typeof candidate.ok === "boolean"
  );
}
