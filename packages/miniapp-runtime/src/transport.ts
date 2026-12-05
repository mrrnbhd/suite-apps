import type { PackCapability } from "@suite/miniapp/capabilities";
import type { MenuSlotAction } from "@suite/miniapp/contracts/menu-bar";
import type { MenuBarHostBridge } from "./menuBar.js";
import type {
  CommandsService,
  Disposable,
  DocumentRecord,
  DocumentSummary,
  FileEntry,
  FileFilter,
  ImportedFolder,
  NotificationOutcome,
  NotificationPermission,
  PackHostFacts,
  PackIdentity,
  PackLaunchContext,
  ProjectionsService,
  RecentDocument,
  RelayService,
  ScheduledNotification,
  ThemeTokens,
} from "./services.js";

/**
 * The boundary between `createPackHost` and one host.
 *
 * A transport is a request channel plus the few facts a host can answer without
 * one: what it is, what it serves, and how it looks. It is deliberately not a
 * `PackHost`: the same object on every host would be a second copy of the
 * contract, and the pack-facing services (which refuse a missing capability,
 * own a file handle's token, and merge the lifecycle events) are the part every
 * host should agree on.
 *
 * Nothing here names Electron, Node, Capacitor, the DOM or React. The desktop
 * transport is its preload; Go's is `postMessage`; a test's is a plain object.
 */

/**
 * A service the pack-facing host can expose but a capability does not describe.
 *
 * Capabilities are the data surface a manifest declares. A feature is a host
 * surface below that level: whether this host can show a native menu bar, ask
 * for a save destination, or watch documents. A host that lacks one leaves the
 * matching member absent, so a pack can check for it instead of drawing a
 * control that does nothing.
 */
export type PackTransportFeature =
  | "launch"
  | "documents.reveal"
  | "documents.pendingChanges"
  | "documents.watch"
  | "files.pickOpen"
  | "files.pickSave"
  | "files.importFile"
  | "files.importFolder"
  | "menuBar"
  | "setTitle"
  | "openExternal"
  | "deepLink";

/** A file the person chose, named by an opaque handle this transport controls. */
export interface PackTransportFileHandle {
  readonly token: string;
  readonly name: string;
  readonly mimeType: string;
  /** The size at the moment the picker answered, so a pack can refuse a huge import early. */
  readonly size: number;
}

/**
 * One request a pack host makes of its transport.
 *
 * A discriminated union rather than a stringly method and a loose record: the
 * Go transport switches on `method` and the compiler names every request it
 * forgot when the union grows. The shapes are the pack-runtime service shapes,
 * not any host's wire format.
 */
export type PackTransportRequest =
  | { readonly method: "launch" }
  | { readonly method: "documents.list" }
  | { readonly method: "documents.create"; readonly name: string }
  | { readonly method: "documents.open"; readonly id: string }
  | {
      readonly method: "documents.save";
      readonly id: string;
      readonly bytes: Uint8Array;
      readonly title?: string;
    }
  | { readonly method: "documents.remove"; readonly id: string }
  | { readonly method: "documents.reveal"; readonly id: string }
  | { readonly method: "documents.pendingChanges" }
  | { readonly method: "documents.watch"; readonly listening: boolean }
  | { readonly method: "recents.list" }
  | { readonly method: "recents.forget"; readonly documentId: string }
  | { readonly method: "storage.get"; readonly key: string }
  | { readonly method: "storage.set"; readonly key: string; readonly value: string }
  | { readonly method: "storage.delete"; readonly key: string }
  | { readonly method: "storage.keys" }
  | { readonly method: "identity.pack" }
  | { readonly method: "identity.sign"; readonly bytes: Uint8Array }
  | { readonly method: "notifications.permission" }
  | { readonly method: "notifications.request" }
  | {
      readonly method: "notifications.schedule";
      readonly notification: ScheduledNotification;
    }
  | { readonly method: "notifications.cancel"; readonly id: string }
  | { readonly method: "notifications.cancelAll" }
  | { readonly method: "files.list"; readonly path?: string }
  | { readonly method: "files.stat"; readonly path: string }
  | { readonly method: "files.mkdir"; readonly path: string }
  | { readonly method: "files.read"; readonly path: string; readonly maxBytes?: number }
  | {
      readonly method: "files.write";
      readonly path: string;
      readonly bytes: Uint8Array;
      readonly atomic?: boolean;
      readonly expectedMtimeMs?: number;
    }
  | { readonly method: "files.rename"; readonly from: string; readonly to: string }
  | { readonly method: "files.remove"; readonly path: string; readonly recursive?: boolean }
  | { readonly method: "files.backup"; readonly path: string }
  | { readonly method: "files.lock"; readonly path: string }
  | { readonly method: "files.unlock"; readonly token: string }
  | { readonly method: "files.pickOpen"; readonly filters: readonly FileFilter[] }
  | { readonly method: "files.pickSave"; readonly suggestedName: string }
  | { readonly method: "files.readHandle"; readonly token: string }
  | { readonly method: "files.writeHandle"; readonly token: string; readonly bytes: Uint8Array }
  | { readonly method: "files.closeHandle"; readonly token: string }
  | {
      readonly method: "files.importFile";
      readonly token: string;
      readonly name?: string;
    }
  | { readonly method: "files.importFolder"; readonly destination?: string }
  | { readonly method: "setTitle"; readonly title: string }
  | { readonly method: "openExternal"; readonly url: string };

/**
 * The events a host pushes into a pack.
 *
 * `flush` is the durability boundary; the pack answers after its listeners
 * settle. A deep link arrives while the tab is already open, and a menu action
 * carries back an id the pack itself put on a control.
 */
export interface PackTransportEvents {
  readonly flush: undefined;
  readonly suspend: undefined;
  readonly resume: undefined;
  readonly "deep-link": string;
  readonly "menu-action": MenuSlotAction;
  /** Ids the host reports while the pack is open. The host never reports a path. */
  readonly "documents-changed": readonly string[];
}

export type PackTransportEvent = keyof PackTransportEvents;

/**
 * One host, seen from the pack's side.
 *
 * `capabilities` is what this pack may use on this host: the host's list
 * narrowed by the manifest's declaration. A pack asks `supports()` rather than
 * probing for a method, and a capability that is absent is refused in words by
 * `createPackHost`.
 */
export interface PackTransport {
  readonly packId: string;
  readonly containerId: string;
  readonly capabilities: readonly PackCapability[];
  /** The surfaces below the capability line that this host actually serves. */
  readonly features: readonly PackTransportFeature[];
  readonly info: PackHostFacts;
  /** The tokens painted for this frame when it was mounted. */
  readonly theme: ThemeTokens;
  /**
   * Callback-shaped surfaces travel as services, not requests.
   *
   * A file handle and a relay connection hold state across calls; a request
   * union would have to invent a token protocol for each. A transport that does
   * not serve one omits it, and the pack-facing host omits the member too.
   */
  readonly relay?: RelayService;
  readonly commands?: CommandsService;
  readonly projections?: ProjectionsService;
  readonly menuBar?: MenuBarHostBridge;
  readonly onDeepLink?: (listener: (url: string) => void) => Disposable;
  request<K extends PackTransportRequest["method"]>(
    request: Extract<PackTransportRequest, { readonly method: K }>,
  ): Promise<PackTransportReplies[K]>;
  on<E extends PackTransportEvent>(
    event: E,
    listener: (payload: PackTransportEvents[E]) => void,
  ): Disposable;
}

/** Everything a transport returns for a picked file, in one place a test can build. */
export type PackTransportPickedFile = PackTransportFileHandle | null;

/** What `files.importFile` and `files.importFolder` answer with. */
export type PackTransportImport = FileEntry;
export type PackTransportFolderImport = ImportedFolder | null;

/** A lock token; the pack-facing host turns it into a `FileLock`. */
export interface PackTransportLock {
  readonly token: string;
  readonly path: string;
}

/** Reply shapes the pack-facing host expects from a transport. Keeping them named stops a drift. */
export interface PackTransportReplies {
  readonly launch: PackLaunchContext;
  readonly "documents.list": readonly DocumentSummary[];
  readonly "documents.create": DocumentSummary;
  readonly "documents.open": DocumentRecord | null;
  readonly "documents.save": DocumentSummary;
  readonly "documents.remove": null;
  readonly "documents.reveal": DocumentSummary | null;
  readonly "documents.pendingChanges": readonly string[];
  readonly "documents.watch": null;
  readonly "recents.list": readonly RecentDocument[];
  readonly "recents.forget": null;
  readonly "storage.get": string | null;
  readonly "storage.set": null;
  readonly "storage.delete": null;
  readonly "storage.keys": readonly string[];
  readonly "identity.pack": PackIdentity;
  readonly "identity.sign": string;
  readonly "notifications.permission": NotificationPermission;
  readonly "notifications.request": NotificationPermission;
  readonly "notifications.schedule": NotificationOutcome;
  readonly "notifications.cancel": null;
  readonly "notifications.cancelAll": null;
  readonly "files.list": readonly FileEntry[];
  readonly "files.stat": FileEntry | null;
  readonly "files.mkdir": null;
  readonly "files.read": Uint8Array;
  readonly "files.write": FileEntry;
  readonly "files.rename": null;
  readonly "files.remove": null;
  readonly "files.backup": string;
  readonly "files.lock": PackTransportLock;
  readonly "files.unlock": null;
  readonly "files.pickOpen": PackTransportPickedFile;
  readonly "files.pickSave": PackTransportPickedFile;
  readonly "files.readHandle": Uint8Array;
  readonly "files.writeHandle": null;
  readonly "files.closeHandle": null;
  readonly "files.importFile": PackTransportImport;
  readonly "files.importFolder": PackTransportFolderImport;
  readonly setTitle: null;
  readonly openExternal: null;
}
