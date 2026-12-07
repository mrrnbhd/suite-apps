import type { MiniappCapability } from "@suite/miniapp/capabilities";
import { Effect, Schema } from "effect";
import type {
  CommandsService,
  DocumentsService,
  FileHandle,
  FilesService,
  IdentityService,
  KeyValueStore,
  Lifecycle,
  NotificationsService,
  ProjectionsService,
  RecentsService,
  RelayService,
  SuperappServices,
  ThemeTokens,
} from "./services.js";
import type {
  MiniappTransport,
  MiniappTransportFeature,
  MiniappTransportFileHandle,
  MiniappTransportRequest,
} from "./transport.js";

/**
 * Build `window.suite` from one transport.
 *
 * This module is the part every superapp shares: capability gating, the sentence a
 * missing capability refuses with, the file-handle lifetime, and the lifecycle
 * wiring. A superapp supplies only a `MiniappTransport`; no Electron, Node, Capacitor,
 * DOM or React import lives here.
 *
 * The rule the shape enforces: a service the superapp cannot serve is omitted when
 * the contract makes it optional, and otherwise refuses with a sentence a miniapp
 * can put in front of a person. Nothing is a silent no-op.
 *
 * ## The refusal is a sentence, not a code
 *
 * `CapabilityRefused` and `FeatureUnavailable` are tagged errors so a caller can tell one
 * kind of refusal from another, but their `message` is the whole point: a miniapp shows it
 * to a person unchanged. The `reason` field carries the same sentence, so a caller that
 * catches the tag still has words to put on screen — an error whose tag the UI had to
 * translate would make every miniapp's copy drift.
 */

/**
 * A file handle used the wrong way, or one this superapp never issued.
 *
 * Both are programming errors in a miniapp, not a person's problem, so they are plain
 * `Error`s that reach a rejecting promise rather than tagged errors a UI would branch on.
 */
class HandleMisused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HandleMisused";
  }
}

class ForeignHandle extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ForeignHandle";
  }
}

/** A capability the superapp does not serve, in the sentence a person reads. */
export class CapabilityRefused extends Schema.TaggedError<CapabilityRefused>()(
  "CapabilityRefused",
  {
    miniappId: Schema.String,
    surface: Schema.String,
    capability: Schema.String,
    reason: Schema.String,
    message: Schema.String,
  },
) {
  constructor(miniappId: string, surface: string, capability: MiniappCapability) {
    const reason = `This superapp does not provide ${surface} to ${miniappId}: the "${capability}" capability is not served here.`;
    super({ miniappId, surface, capability, reason, message: reason });
  }
}

/**
 * A transport that claims a capability and supplies no service.
 *
 * The superapp is wired wrong, which is a bug in the host rather than a refusal to show a
 * person, so building the services fails immediately instead of handing a miniapp a member
 * that does nothing until the first call.
 */
export class TransportMisconfigured extends Schema.TaggedError<TransportMisconfigured>()(
  "TransportMisconfigured",
  {
    miniappId: Schema.String,
    capability: Schema.String,
    message: Schema.String,
  },
) {}

/** A superapp surface below the capability line that this transport does not serve. */
export class FeatureUnavailable extends Schema.TaggedError<FeatureUnavailable>()(
  "FeatureUnavailable",
  {
    miniappId: Schema.String,
    surface: Schema.String,
    reason: Schema.String,
    message: Schema.String,
  },
) {
  constructor(miniappId: string, surface: string) {
    const reason = `This superapp does not provide ${surface} to ${miniappId}.`;
    super({ miniappId, surface, reason, message: reason });
  }
}

/**
 * A service method that refuses every call with the same sentence.
 *
 * The service interfaces are `Promise`-shaped, so this is a rejecting promise rather than a
 * throwing call — the miniapp already `await`s and catches it. The error is the tagged class,
 * which is also an `Error`, so `instanceof Error` and `instanceof CapabilityRefused` both hold.
 */
function refusing<T>(error: CapabilityRefused | FeatureUnavailable): () => Promise<T> {
  return () => Promise.reject(error);
}

/** A documents service that refuses every call with the same sentence. */
function refusingDocuments(miniappId: string): DocumentsService {
  const fail = refusing<never>(new CapabilityRefused(miniappId, "documents", "documents"));
  return { list: fail, create: fail, open: fail, save: fail, remove: fail };
}

/** A files service that refuses every call with the same sentence. */
function refusingFiles(miniappId: string): FilesService {
  const fail = refusing<never>(new CapabilityRefused(miniappId, "files", "files"));
  return {
    list: fail,
    stat: fail,
    mkdir: fail,
    read: fail,
    write: fail,
    rename: fail,
    remove: fail,
    backup: fail,
    lock: fail,
    pickOpen: fail,
    pickSave: fail,
    importFile: fail,
  };
}

function refusingRecents(miniappId: string): RecentsService {
  const fail = refusing<never>(new CapabilityRefused(miniappId, "recents", "recents"));
  return { list: fail, forget: fail };
}

function refusingStorage(miniappId: string): KeyValueStore {
  const fail = refusing<never>(new CapabilityRefused(miniappId, "storage", "storage"));
  return { get: fail, set: fail, delete: fail, keys: fail };
}

function refusingIdentity(miniappId: string): IdentityService {
  const fail = refusing<never>(
    new CapabilityRefused(miniappId, "a miniapp identity", "identity.miniapp"),
  );
  return { miniapp: fail, sign: fail };
}

function refusingNotifications(miniappId: string): NotificationsService {
  const fail = refusing<never>(new CapabilityRefused(miniappId, "notifications", "notifications"));
  return {
    permission: fail,
    request: fail,
    schedule: fail,
    cancel: fail,
    cancelAll: fail,
  };
}

/**
 * Fail construction with a tagged refusal.
 *
 * A sync guard, not a promise edge: `createSuperappServices` has no caller to reject to, and
 * returning a value a bootstrap would ignore is exactly the half-wired miniapp this prevents.
 */
function refuseWiring(error: TransportMisconfigured): never {
  return Effect.runSync(Effect.fail(error));
}

export interface SuperappServicesOptions {
  /**
   * The capabilities the manifest declared, when the transport knows only what
   * the superapp serves. The miniapp sees the intersection.
   */
  readonly declaredCapabilities?: readonly MiniappCapability[];
}

/**
 * The superapp a miniapp sees, built from one transport.
 *
 * `declaredCapabilities` narrows the transport's list once more: a superapp may
 * serve a capability this miniapp never declared, and the miniapp must not be able to
 * use it. A transport that already received the intersection can leave it out.
 */
export function createSuperappServices(
  transport: MiniappTransport,
  options: SuperappServicesOptions = {},
): SuperappServices {
  const { miniappId, containerId } = transport;
  const declared = options.declaredCapabilities;
  const capabilities: readonly MiniappCapability[] =
    declared === undefined
      ? transport.capabilities
      : transport.capabilities.filter((capability) => declared.includes(capability));
  const can = (capability: MiniappCapability): boolean => capabilities.includes(capability);
  const feature = (name: MiniappTransportFeature): boolean => transport.features.includes(name);
  const request = <K extends MiniappTransportRequest["method"]>(
    value: Extract<MiniappTransportRequest, { readonly method: K }>,
  ) => transport.request(value);

  const handles = new WeakMap<FileHandle, { readonly token: string; readonly writable: boolean }>();

  /**
   * A fire-and-forget request whose failure is only a console line.
   *
   * `setTitle` and the document watch are the two surfaces a miniapp calls without waiting,
   * because neither has anything to do with its own state. A promise that rejected with no
   * handler would surface as an unhandled rejection; this one line consumes it.
   */
  function reportRequestFailure(pending: Promise<unknown>, context: string): void {
    pending.then(undefined, (error: unknown) => {
      console.error(`Suite miniapp ${miniappId}: ${context}`, error);
    });
  }

  /** Start or stop the superapp's document watch, best effort. */
  function watchDocuments(listening: boolean): void {
    reportRequestFailure(
      request({ method: "documents.watch", listening }),
      "the superapp did not change its document watch",
    );
  }

  function handleFor(picked: MiniappTransportFileHandle, writable: boolean): FileHandle {
    const handle: FileHandle = {
      // A snapshot, as the desktop superapp gives: the size and mtime at the moment
      // the picker answered. Resizing a file does not rewrite this value.
      info: { name: picked.name, size: picked.size, mtimeMs: Date.now() },
      read: () => {
        if (writable) {
          return Promise.reject(
            new HandleMisused("This file was opened for saving, so it has no contents to read."),
          );
        }
        return request({ method: "files.readHandle", token: picked.token });
      },
      write: (bytes) => {
        if (!writable) {
          return Promise.reject(
            new HandleMisused("This file was opened for reading, so it cannot be written."),
          );
        }
        return request({ method: "files.writeHandle", token: picked.token, bytes }).then(
          () => undefined,
        );
      },
      close: () => {
        handles.delete(handle);
        return request({ method: "files.closeHandle", token: picked.token }).then(() => undefined);
      },
    };
    handles.set(handle, { token: picked.token, writable });
    return handle;
  }

  /**
   * The token a picked handle was issued under.
   *
   * A handle this superapp never issued is a programming error in the miniapp, so it is a
   * rejection the caller already catches, not a crash in the middle of a request.
   */
  function tokenFor(handle: FileHandle): string | null {
    return handles.get(handle)?.token ?? null;
  }

  const documents: DocumentsService = !can("documents")
    ? refusingDocuments(miniappId)
    : {
        list: () => request({ method: "documents.list" }),
        create: (name) => request({ method: "documents.create", name }),
        open: (id) => request({ method: "documents.open", id }),
        save: (id, bytes) => request({ method: "documents.save", id, bytes }),
        remove: (id) => request({ method: "documents.remove", id }).then(() => undefined),
      };

  if (can("documents") && feature("documents.reveal")) {
    documents.reveal = (id) => request({ method: "documents.reveal", id });
  }
  if (can("documents") && feature("documents.pendingChanges")) {
    documents.pendingChanges = () => request({ method: "documents.pendingChanges" });
  }
  if (can("documents") && feature("documents.watch")) {
    documents.onChanged = (listener) => {
      // Watching is best effort: a superapp that cannot start it still hands back an
      // unsubscribe, and a miniapp that never hears a change is no worse than one that does.
      watchDocuments(true);
      const off = transport.on("documents-changed", (ids) => listener(ids));
      return () => {
        off();
        watchDocuments(false);
      };
    };
  }

  const files: FilesService = !can("files")
    ? refusingFiles(miniappId)
    : {
        list: (path) => request({ method: "files.list", ...(path === undefined ? {} : { path }) }),
        stat: (path) => request({ method: "files.stat", path }),
        mkdir: (path) => request({ method: "files.mkdir", path }).then(() => undefined),
        read: (path, readOptions) =>
          request({
            method: "files.read",
            path,
            ...(readOptions?.maxBytes === undefined ? {} : { maxBytes: readOptions.maxBytes }),
          }),
        write: (path, bytes, writeOptions) =>
          request({
            method: "files.write",
            path,
            bytes,
            ...(writeOptions?.atomic === undefined ? {} : { atomic: writeOptions.atomic }),
            ...(writeOptions?.expectedMtimeMs === undefined
              ? {}
              : { expectedMtimeMs: writeOptions.expectedMtimeMs }),
          }),
        rename: (from, to) => request({ method: "files.rename", from, to }).then(() => undefined),
        remove: (path, removeOptions) =>
          request({
            method: "files.remove",
            path,
            ...(removeOptions?.recursive === undefined
              ? {}
              : { recursive: removeOptions.recursive }),
          }).then(() => undefined),
        backup: (path) => request({ method: "files.backup", path }),
        lock: (path) =>
          request({ method: "files.lock", path }).then((issued) => ({
            path: issued.path,
            release: () =>
              request({ method: "files.unlock", token: issued.token }).then(() => undefined),
          })),
        pickOpen: (filters = []) => {
          if (!feature("files.pickOpen")) {
            return Promise.reject(new FeatureUnavailable(miniappId, "a file picker"));
          }
          return request({ method: "files.pickOpen", filters }).then((picked) =>
            picked === null ? null : handleFor(picked, false),
          );
        },
        pickSave: (suggestedName) => {
          if (!feature("files.pickSave")) {
            return Promise.reject(new FeatureUnavailable(miniappId, "a save destination"));
          }
          return request({ method: "files.pickSave", suggestedName }).then((picked) =>
            picked === null ? null : handleFor(picked, true),
          );
        },
        importFile: (handle, name) => {
          if (!feature("files.importFile")) {
            return Promise.reject(new FeatureUnavailable(miniappId, "file import"));
          }
          // Resolving the token can refuse, so it is inside the returned promise rather than
          // thrown before one exists: a miniapp awaits this call and catches the refusal.
          const token = tokenFor(handle);
          if (token === null) {
            return Promise.reject(
              new ForeignHandle("that file did not come from this superapp's picker"),
            );
          }
          return request({
            method: "files.importFile",
            token,
            ...(name === undefined ? {} : { name }),
          });
        },
      };

  if (can("files") && feature("files.importFolder")) {
    files.importFolder = (destination) =>
      request({
        method: "files.importFolder",
        ...(destination === undefined ? {} : { destination }),
      });
  }

  const recents: RecentsService = !can("recents")
    ? refusingRecents(miniappId)
    : {
        list: () => request({ method: "recents.list" }),
        forget: (documentId) =>
          request({ method: "recents.forget", documentId }).then(() => undefined),
      };

  const storage: KeyValueStore = !can("storage")
    ? refusingStorage(miniappId)
    : {
        get: (key) => request({ method: "storage.get", key }),
        set: (key, value) => request({ method: "storage.set", key, value }).then(() => undefined),
        delete: (key) => request({ method: "storage.delete", key }).then(() => undefined),
        keys: () => request({ method: "storage.keys" }),
      };

  const identity: IdentityService = !can("identity.miniapp")
    ? refusingIdentity(miniappId)
    : {
        miniapp: () => request({ method: "identity.miniapp" }),
        sign: (bytes) => request({ method: "identity.sign", bytes }),
      };

  const notifications: NotificationsService = !can("notifications")
    ? refusingNotifications(miniappId)
    : {
        permission: () => request({ method: "notifications.permission" }),
        request: () => request({ method: "notifications.request" }),
        schedule: (notification) => request({ method: "notifications.schedule", notification }),
        cancel: (id) => request({ method: "notifications.cancel", id }).then(() => undefined),
        cancelAll: () => request({ method: "notifications.cancelAll" }).then(() => undefined),
      };

  // A transport that claims a capability but supplies no service is a wiring error, and it
  // fails here, at construction. A miniapp that booted "healthy" and only refused on its first
  // relay call would look fine until the moment a person tried to share a workspace, which is
  // the worst time to discover a missing service.
  //
  // This fails synchronously, the same shape #666 kept for `assertRelativePath`: a guard whose
  // failure a caller cannot observe is not a guard. `createSuperappServices` is called
  // synchronously by a miniapp's bootstrap and has no promise to reject, so a returned error
  // value would be dropped on the floor and the miniapp would boot half-wired. `refuseWiring`
  // is a `runSync` over the tagged failure, so the throw is the runtime's rather than a bare
  // `throw` here, and the value stays a `Schema.TaggedError` a test can match by `_tag`.
  if (can("relay") && transport.relay === undefined) {
    refuseWiring(
      new TransportMisconfigured({
        miniappId,
        capability: "relay",
        message: `This transport claims the "relay" capability for ${miniappId} but supplies no relay service.`,
      }),
    );
  }
  if (can("commands") && transport.commands === undefined) {
    refuseWiring(
      new TransportMisconfigured({
        miniappId,
        capability: "commands",
        message: `This transport claims the "commands" capability for ${miniappId} but supplies no commands service.`,
      }),
    );
  }
  const relay: RelayService | undefined = can("relay") ? transport.relay : undefined;
  const commands: CommandsService | undefined = can("commands") ? transport.commands : undefined;
  const projections: ProjectionsService | undefined = transport.projections;

  const lifecycle: Lifecycle = {
    onSuspend: (listener) => transport.on("suspend", () => listener()),
    onResume: (listener) => transport.on("resume", () => listener()),
    onFlush: (listener) => transport.on("flush", () => listener()),
  };

  const theme: ThemeTokens = transport.theme;

  const superapp: SuperappServices = {
    miniappId,
    containerId,
    capabilities,
    supports: (capability) => capabilities.includes(capability),
    launch: () =>
      feature("launch")
        ? request({ method: "launch" })
        : Promise.reject(new FeatureUnavailable(miniappId, "a launch context")),
    info: () => Promise.resolve(transport.info),
    files,
    documents,
    recents,
    storage,
    identity,
    notifications,
    ...(relay === undefined ? {} : { relay }),
    ...(commands === undefined ? {} : { commands }),
    ...(projections === undefined ? {} : { projections }),
    ...(feature("menuBar") && transport.menuBar !== undefined
      ? { menuBar: transport.menuBar }
      : {}),
    ...(feature("setTitle")
      ? {
          setTitle: (title: string) => {
            reportRequestFailure(
              request({ method: "setTitle", title }),
              `the superapp did not rename the tab`,
            );
          },
        }
      : {}),
    ...(feature("openExternal") && can("network")
      ? {
          openExternal: (url: string) =>
            request({ method: "openExternal", url }).then(() => undefined),
        }
      : {}),
    ...(feature("deepLink") && transport.onDeepLink !== undefined
      ? { onDeepLink: transport.onDeepLink }
      : {}),
    theme,
    lifecycle,
  };

  return superapp;
}

/**
 * Install the superapp as `window.suite`.
 *
 * The miniapp-side half of the install. A bootstrap calls this before the miniapp's
 * own script runs, so a miniapp's first `window.suite` read is the superapp's object.
 * `scope` is a parameter so a test asserts the assignment without a browser.
 */
export function installSuperappServices(
  superapp: SuperappServices,
  scope: unknown = globalThis,
): SuperappServices {
  if (typeof scope === "object" && scope !== null) {
    (scope as { suite?: SuperappServices }).suite = superapp;
  }
  return superapp;
}
