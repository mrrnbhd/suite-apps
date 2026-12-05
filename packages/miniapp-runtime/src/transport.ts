import type { MiniappCapability } from "@suite/miniapp/capabilities";
import type { MenuSlotAction } from "@suite/miniapp/contracts/menu-bar";
import type { MenuBarSuperappBridge } from "./menuBar.js";
import type {
  CommandsService,
  Disposable,
  DocumentRecord,
  DocumentSummary,
  FileEntry,
  FileFilter,
  ImportedFolder,
  MiniappIdentity,
  MiniappLaunchContext,
  NotificationOutcome,
  NotificationPermission,
  ProjectionsService,
  RecentDocument,
  RelayService,
  ScheduledNotification,
  SuperappFacts,
  ThemeTokens,
} from "./services.js";

/**
 * The boundary between `createSuperappServices` and one superapp.
 *
 * A transport is a request channel plus the few facts a superapp can answer without
 * one: what it is, what it serves, and how it looks. It is deliberately not a
 * `SuperappServices`: the same object on every superapp would be a second copy of the
 * contract, and the miniapp-facing services (which refuse a missing capability,
 * own a file handle's token, and merge the lifecycle events) are the part every
 * superapp should agree on.
 *
 * Nothing here names Electron, Node, Capacitor, the DOM or React. The desktop
 * transport is its preload; Go's is `postMessage`; a test's is a plain object.
 */

/**
 * A service the miniapp-facing superapp can expose but a capability does not describe.
 *
 * Capabilities are the data surface a manifest declares. A feature is a superapp
 * surface below that level: whether this superapp can show a native menu bar, ask
 * for a save destination, or watch documents. A superapp that lacks one leaves the
 * matching member absent, so a miniapp can check for it instead of drawing a
 * control that does nothing.
 */
export type MiniappTransportFeature =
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
export interface MiniappTransportFileHandle {
  readonly token: string;
  readonly name: string;
  readonly mimeType: string;
  /** The size at the moment the picker answered, so a miniapp can refuse a huge import early. */
  readonly size: number;
}

/**
 * One request a miniapp superapp makes of its transport.
 *
 * A discriminated union rather than a stringly method and a loose record: the
 * Go transport switches on `method` and the compiler names every request it
 * forgot when the union grows. The shapes are the miniapp-runtime service shapes,
 * not any superapp's wire format.
 */
export type MiniappTransportRequest =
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
  | { readonly method: "identity.miniapp" }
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
 * The events a superapp pushes into a miniapp.
 *
 * `flush` is the durability boundary; the miniapp answers after its listeners
 * settle. A deep link arrives while the tab is already open, and a menu action
 * carries back an id the miniapp itself put on a control.
 */
export interface MiniappTransportEvents {
  readonly flush: undefined;
  readonly suspend: undefined;
  readonly resume: undefined;
  readonly "deep-link": string;
  readonly "menu-action": MenuSlotAction;
  /** Ids the superapp reports while the miniapp is open. The superapp never reports a path. */
  readonly "documents-changed": readonly string[];
}

export type MiniappTransportEvent = keyof MiniappTransportEvents;

/**
 * One superapp, seen from the miniapp's side.
 *
 * `capabilities` is what this miniapp may use on this superapp: the superapp's list
 * narrowed by the manifest's declaration. A miniapp asks `supports()` rather than
 * probing for a method, and a capability that is absent is refused in words by
 * `createSuperappServices`.
 */
export interface MiniappTransport {
  readonly miniappId: string;
  readonly containerId: string;
  readonly capabilities: readonly MiniappCapability[];
  /** The surfaces below the capability line that this superapp actually serves. */
  readonly features: readonly MiniappTransportFeature[];
  readonly info: SuperappFacts;
  /** The tokens painted for this frame when it was mounted. */
  readonly theme: ThemeTokens;
  /**
   * Callback-shaped surfaces travel as services, not requests.
   *
   * A file handle and a relay connection hold state across calls; a request
   * union would have to invent a token protocol for each. A transport that does
   * not serve one omits it, and the miniapp-facing superapp omits the member too.
   */
  readonly relay?: RelayService;
  readonly commands?: CommandsService;
  readonly projections?: ProjectionsService;
  readonly menuBar?: MenuBarSuperappBridge;
  readonly onDeepLink?: (listener: (url: string) => void) => Disposable;
  request<K extends MiniappTransportRequest["method"]>(
    request: Extract<MiniappTransportRequest, { readonly method: K }>,
  ): Promise<MiniappTransportReplies[K]>;
  on<E extends MiniappTransportEvent>(
    event: E,
    listener: (payload: MiniappTransportEvents[E]) => void,
  ): Disposable;
}

/** Everything a transport returns for a picked file, in one place a test can build. */
export type MiniappTransportPickedFile = MiniappTransportFileHandle | null;

/** What `files.importFile` and `files.importFolder` answer with. */
export type MiniappTransportImport = FileEntry;
export type MiniappTransportFolderImport = ImportedFolder | null;

/** A lock token; the miniapp-facing superapp turns it into a `FileLock`. */
export interface MiniappTransportLock {
  readonly token: string;
  readonly path: string;
}

/** Reply shapes the miniapp-facing superapp expects from a transport. Keeping them named stops a drift. */
export interface MiniappTransportReplies {
  readonly launch: MiniappLaunchContext;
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
  readonly "identity.miniapp": MiniappIdentity;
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
  readonly "files.lock": MiniappTransportLock;
  readonly "files.unlock": null;
  readonly "files.pickOpen": MiniappTransportPickedFile;
  readonly "files.pickSave": MiniappTransportPickedFile;
  readonly "files.readHandle": Uint8Array;
  readonly "files.writeHandle": null;
  readonly "files.closeHandle": null;
  readonly "files.importFile": MiniappTransportImport;
  readonly "files.importFolder": MiniappTransportFolderImport;
  readonly setTitle: null;
  readonly openExternal: null;
}
