import type { MiniappCapability } from "@suite/miniapp/capabilities";
import type {
  CommandProviderRequest,
  CommandProviderResponse,
} from "@suite/miniapp/contracts/commands";
import type { MenuBarSuperappBridge } from "./menuBar.js";

/**
 * The services a miniapp sees.
 *
 * These are the miniapp-side types. They describe the superapp a miniapp is written
 * against and the target shape of `window.suite`; the v1 desktop superapp implements
 * a subset (documents with reveal and a change watch, files with a bounded
 * folder import, the recent list, launch and the small info surface) and refuses
 * the rest at discovery. Neither side imports Electron or Node from this
 * package.
 */

export type Disposable = () => void;

export interface FileEntry {
  /** Relative, slash-separated path inside the miniapp's root. */
  readonly path: string;
  readonly name: string;
  readonly kind: "file" | "directory";
  readonly size: number;
  readonly mtimeMs: number;
}

export interface FileReadOptions {
  readonly maxBytes?: number;
}

export interface FileWriteOptions {
  readonly atomic?: boolean;
  /**
   * Refuse the write when the file's mtime is not this value. The superapp compares
   * before it writes, so a stale writer loses instead of overwriting a newer one.
   */
  readonly expectedMtimeMs?: number;
}

export interface FileLock {
  readonly path: string;
  release(): Promise<void>;
}

/**
 * The miniapp's files.
 *
 * The first group is scoped to the miniapp's own root: relative paths only, superapp
 * owned atomic writes, backups and locks. The second group is the user-consented
 * external file surface: a person picks a file or a destination, and the miniapp
 * reads or writes through a handle without learning the path.
 */
export interface FilesService {
  list(path?: string): Promise<readonly FileEntry[]>;
  stat(path: string): Promise<FileEntry | null>;
  mkdir(path: string): Promise<void>;
  read(path: string, options?: FileReadOptions): Promise<Uint8Array>;
  write(path: string, bytes: Uint8Array, options?: FileWriteOptions): Promise<FileEntry>;
  rename(from: string, to: string): Promise<void>;
  remove(path: string, options?: { readonly recursive?: boolean }): Promise<void>;
  /** Superapp-managed backup; returns the relative path of the backup file. */
  backup(path: string): Promise<string>;
  lock(path: string): Promise<FileLock>;

  /** A person-consented file from the platform picker. */
  pickOpen(filters?: readonly FileFilter[]): Promise<FileHandle | null>;
  /** A person-chosen destination. The miniapp writes through the handle. */
  pickSave(suggestedName: string): Promise<FileHandle | null>;
  /** Copy an open external file into the miniapp's own root. */
  importFile(handle: FileHandle, name?: string): Promise<FileEntry>;
  /**
   * Ask the person for a folder and copy it into the miniapp's own root.
   *
   * The superapp owns the picker and the copy rules; the source path never crosses.
   * The result names a relative directory inside the miniapp's root plus the files
   * it holds. A superapp without this surface leaves it absent, so a miniapp can say so
   * rather than pretend a folder import happened.
   */
  importFolder?(destination?: string): Promise<ImportedFolder | null>;
}

/** What a folder import leaves in the miniapp's own root. The source path is not here. */
export interface ImportedFolder {
  /** Relative, slash-separated directory inside the miniapp's root. */
  readonly path: string;
  /** Every copied file, with paths relative to the miniapp root, not to `path`. */
  readonly entries: readonly FileEntry[];
}

export interface FileFilter {
  readonly name: string;
  /** Bare, lower-case, without a dot. */
  readonly extensions: readonly string[];
}

export interface FileHandleInfo {
  readonly name: string;
  readonly size: number;
  readonly mtimeMs: number;
}

export interface FileHandle {
  readonly info: FileHandleInfo;
  read(): Promise<Uint8Array>;
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

export interface RelayConnectOptions {
  /** `ws://127.0.0.1` for a loopback relay, or `wss://` with a certificate pin. */
  readonly url: string;
  /** SHA-256 of the relay certificate, required for `wss://`. */
  readonly certificateSha256?: string;
}

export interface RelayConnection {
  send(frame: Uint8Array): Promise<void>;
  onFrame(listener: (frame: Uint8Array) => void): Disposable;
  onClose(listener: (reason: string) => void): Disposable;
  close(): Promise<void>;
}

export interface RelayService {
  /** The superapp opens and pins the socket; frames stay opaque to the superapp. */
  connect(options: RelayConnectOptions): Promise<RelayConnection>;
}

export interface CommandRegistration {
  readonly id: string;
  readonly title: string;
  readonly category?: string;
  readonly keybinding?: string;
  run(): void | Promise<void>;
}

export interface CommandsService {
  register(command: CommandRegistration): Disposable;
  execute(id: string): Promise<void>;
  /**
   * Bind a provider entry the manifest lists under `contributions.providers`.
   *
   * The superapp invokes only a declared entry, over the scoped command channel,
   * and hands it a request with no document bytes. Returning a malformed answer
   * is refused by the superapp rather than painted.
   */
  provide(
    entry: string,
    handler: (
      request: CommandProviderRequest,
    ) => CommandProviderResponse | Promise<CommandProviderResponse>,
  ): Disposable;
}

/**
 * The miniapp's own identity (S2.6, S4.7).
 *
 * A superapp derives this key per `(publisher id, miniapp id)` from its device key and
 * hands the miniapp only the public half. The miniapp never sees the device key or the
 * derived secret. `sign` is the superapp's signing call for the miniapp's own data; a
 * relay frame, a relay role record and a membership change are refused there.
 */
export interface MiniappIdentity {
  readonly publisherId: string;
  readonly miniappId: string;
  readonly algorithm: "Ed25519";
  readonly publicKey: string;
  /** The key's SHA-256 fingerprint, in the same form a publisher key uses. */
  readonly fingerprint: string;
}

export interface IdentityService {
  /** This miniapp's derived public identity. */
  miniapp(): Promise<MiniappIdentity>;
  /** Sign bytes as this miniapp's own data. The superapp refuses relay and role use. */
  sign(bytes: Uint8Array): Promise<string>;
}

export type NotificationPermission = "granted" | "denied" | "prompt" | "unsupported";

export interface ScheduledNotification {
  readonly id: string;
  readonly title: string;
  readonly at: number;
}

export interface NotificationOutcome {
  readonly ok: boolean;
  readonly permission: NotificationPermission;
  readonly reason?: "denied" | "unsupported" | "failed";
}

export interface NotificationsService {
  permission(): Promise<NotificationPermission>;
  request(): Promise<NotificationPermission>;
  schedule(notification: ScheduledNotification): Promise<NotificationOutcome>;
  cancel(id: string): Promise<void>;
  cancelAll(): Promise<void>;
}

/** The read-only handle a declared projection receives. It names one document and no path. */
export interface ProjectionDocument {
  readonly id: string;
  readonly version: number;
  read(): Promise<Uint8Array>;
}

/** One display row a projection returns. The superapp adds the miniapp id and capture time. */
export interface ProjectedReminder {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  /** Epoch milliseconds, not a wall-clock string. */
  readonly at: number;
  /** A `suite://<miniapp-id>/...` link the superapp routes on click. */
  readonly deepLink: string;
}

/**
 * The miniapp-owned half of a declared projection (S6.3).
 *
 * A miniapp binds the entry its manifest names. The superapp calls only that entry,
 * with a handle scoped to the document it already resolved. The miniapp formats
 * the rows; the superapp schedules and delivers them.
 */
export interface ProjectionsService {
  register(
    entry: string,
    handler: (document: ProjectionDocument) => Promise<readonly ProjectedReminder[]>,
  ): Disposable;
}

export interface DocumentSummary {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly updatedAt: number;
}

export interface DocumentRecord extends DocumentSummary {
  readonly bytes: Uint8Array;
}

export interface DocumentsService {
  list(): Promise<readonly DocumentSummary[]>;
  create(name: string): Promise<DocumentSummary>;
  open(id: string): Promise<DocumentRecord | null>;
  save(id: string, bytes: Uint8Array): Promise<DocumentSummary>;
  remove(id: string): Promise<void>;
  /**
   * Ask the superapp to show this document where the superapp keeps it.
   *
   * The miniapp names a document it already owns; the superapp opens the file manager
   * at the device copy. The absolute path never crosses, and a superapp without a
   * file manager leaves the method absent rather than inventing one.
   */
  reveal?(id: string): Promise<DocumentSummary | null>;
  /**
   * Documents that changed since this miniapp last saw them.
   *
   * The superapp compares its own record with the files on disk, so a change made
   * while the miniapp was closed (or while the superapp was off) is still reported on
   * the next start. Newest first is not guaranteed; ids only.
   */
  pendingChanges?(): Promise<readonly string[]>;
  /**
   * Ask the superapp to watch this miniapp's own documents while the miniapp is open.
   *
   * The superapp delivers ids, never paths. Nothing is delivered while the miniapp is
   * closed; `pendingChanges` is what it reads when it starts. A miniapp must not
   * poll a directory itself.
   */
  onChanged?(listener: (documentIds: readonly string[]) => void): Disposable;
}

/**
 * One row of the superapp's recent list.
 *
 * `documentId` and `name` are present only for a document this miniapp owns.
 * Another miniapp's entry keeps its miniapp id and time, because no miniapp may
 * enumerate another miniapp's documents (S11.1); the superapp still keeps the
 * cross-miniapp record for its own launcher.
 */
export interface RecentDocument {
  readonly miniappId: string;
  readonly documentId: string | null;
  readonly name: string | null;
  /** Epoch milliseconds when the superapp recorded the open. */
  readonly openedAt: number;
}

/**
 * The superapp's recent list (S11.3).
 *
 * The superapp records an open; a miniapp reads metadata, never content, and "forget"
 * removes the row rather than deleting a document.
 */
export interface RecentsService {
  list(): Promise<readonly RecentDocument[]>;
  /** Remove this miniapp's row for one document. The document itself stays. */
  forget(documentId: string): Promise<void>;
}

/** Small persisted values, namespaced per miniapp by the superapp. */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<readonly string[]>;
}

export interface ThemeTokens {
  readonly scheme: "light" | "dark";
  readonly density: string;
  readonly cssVariables: Readonly<Record<string, string>>;
}

export interface Lifecycle {
  /** The superapp is about to hide or discard this view; write anything pending. */
  onSuspend(listener: () => void | Promise<void>): Disposable;
  onResume(listener: () => void): Disposable;
  /** Called before the superapp destroys the view. */
  onFlush(listener: () => void | Promise<void>): Disposable;
}

/**
 * Why a miniapp's view was opened.
 *
 * `document` is the superapp naming one of the miniapp's documents: open that id. `create` is the superapp
 * asking for a new one: make it, open it, and ask for any settings first if the miniapp needs them.
 * `launcher` means the superapp made no choice, and is what a miniapp that cannot honour the other two
 * kinds falls back to. `deep-link` and `file` are the routes a person can take from outside.
 */
export type MiniappLaunchContext =
  | { readonly kind: "launcher" }
  | { readonly kind: "document"; readonly documentId: string }
  | { readonly kind: "create" }
  | { readonly kind: "deep-link"; readonly url: string }
  | { readonly kind: "file"; readonly file: FileHandle };

/** What a miniapp superapp tells a miniapp about itself. No path, key or document. */
export interface SuperappFacts {
  readonly id: string;
  readonly name: string;
  readonly containerId: string;
  /** The superapp's platform word, used by `superappPlatform` in the shared bridge. */
  readonly platform: string;
  /** What this superapp serves, before the manifest's own declaration narrows it. */
  readonly capabilities: readonly MiniappCapability[];
}

/**
 * The object exposed as `window.suite`.
 *
 * A miniapp may use only what its manifest declares. `capabilities` and `supports`
 * answer that question directly; the services a superapp cannot serve are either
 * absent (optional members) or refuse in a sentence a miniapp can show. A service
 * is never a silent no-op.
 */
export interface SuperappServices {
  readonly miniappId: string;
  readonly containerId: string;
  /** What this miniapp may use on this superapp: the superapp's list narrowed by the manifest. */
  readonly capabilities: readonly MiniappCapability[];
  /** Ask before calling a surface a manifest may not declare. */
  supports(capability: MiniappCapability): boolean;
  /** The context this tab was opened with. Async because it crosses the bridge. */
  launch(): Promise<MiniappLaunchContext>;
  /** This superapp's identity and the capabilities this miniapp can use. */
  info(): Promise<SuperappFacts>;
  readonly files: FilesService;
  readonly documents: DocumentsService;
  readonly recents: RecentsService;
  readonly storage: KeyValueStore;
  readonly identity: IdentityService;
  /** Absent on a superapp that does not serve the `relay` capability. */
  readonly relay?: RelayService;
  /** Absent on a superapp that does not serve the `commands` capability. */
  readonly commands?: CommandsService;
  readonly notifications: NotificationsService;
  /** Absent on a superapp that does not serve projected reminders. */
  readonly projections?: ProjectionsService;
  readonly theme: ThemeTokens;
  readonly lifecycle: Lifecycle;
  /** Rename this tab. Absent when the superapp has no chrome to rename. */
  setTitle?(title: string): void;
  /** Open a link outside the miniapp. Requires the `network` capability. */
  openExternal?(url: string): Promise<void>;
  /** Present only when the superapp draws one bar for every miniapp. */
  readonly menuBar?: MenuBarSuperappBridge;
  /** A link the superapp routes to this tab while it is already open. */
  onDeepLink?(listener: (url: string) => void): Disposable;
}
