import type { PackCapability } from "@suite/miniapp/capabilities";
import type {
  CommandsService,
  DocumentsService,
  FileHandle,
  FilesService,
  IdentityService,
  KeyValueStore,
  Lifecycle,
  NotificationsService,
  PackHost,
  ProjectionsService,
  RecentsService,
  RelayService,
  ThemeTokens,
} from "./services.js";
import type {
  PackTransport,
  PackTransportFeature,
  PackTransportFileHandle,
  PackTransportRequest,
} from "./transport.js";

/**
 * Build `window.suite` from one transport.
 *
 * This module is the part every host shares: capability gating, the sentence a
 * missing capability refuses with, the file-handle lifetime, and the lifecycle
 * wiring. A host supplies only a `PackTransport`; no Electron, Node, Capacitor,
 * DOM or React import lives here.
 *
 * The rule the shape enforces: a service the host cannot serve is omitted when
 * the contract makes it optional, and otherwise refuses with a sentence a pack
 * can put in front of a person. Nothing is a silent no-op.
 */

function capSentence(packId: string, surface: string, capability: PackCapability): Error {
  return new Error(
    `This host does not provide ${surface} to ${packId}: the "${capability}" capability is not served here.`,
  );
}

function featureSentence(packId: string, surface: string): Error {
  return new Error(`This host does not provide ${surface} to ${packId}.`);
}

/** A documents service that refuses every call with the same sentence. */
function refusingDocuments(packId: string): DocumentsService {
  const fail = async (): Promise<never> => {
    throw capSentence(packId, "documents", "documents");
  };
  return { list: fail, create: fail, open: fail, save: fail, remove: fail };
}

/** A files service that refuses every call with the same sentence. */
function refusingFiles(packId: string): FilesService {
  const fail = async (): Promise<never> => {
    throw capSentence(packId, "files", "files");
  };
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

function refusingRecents(packId: string): RecentsService {
  const fail = async (): Promise<never> => {
    throw capSentence(packId, "recents", "recents");
  };
  return { list: fail, forget: fail };
}

function refusingStorage(packId: string): KeyValueStore {
  const fail = async (): Promise<never> => {
    throw capSentence(packId, "storage", "storage");
  };
  return { get: fail, set: fail, delete: fail, keys: fail };
}

function refusingIdentity(packId: string): IdentityService {
  const fail = async (): Promise<never> => {
    throw capSentence(packId, "a pack identity", "identity.pack");
  };
  return { pack: fail, sign: fail };
}

function refusingNotifications(packId: string): NotificationsService {
  const fail = async (): Promise<never> => {
    throw capSentence(packId, "notifications", "notifications");
  };
  return {
    permission: fail,
    request: fail,
    schedule: fail,
    cancel: fail,
    cancelAll: fail,
  };
}

export interface PackHostOptions {
  /**
   * The capabilities the manifest declared, when the transport knows only what
   * the host serves. The pack sees the intersection.
   */
  readonly declaredCapabilities?: readonly PackCapability[];
}

/**
 * The host a pack sees, built from one transport.
 *
 * `declaredCapabilities` narrows the transport's list once more: a host may
 * serve a capability this pack never declared, and the pack must not be able to
 * use it. A transport that already received the intersection can leave it out.
 */
export function createPackHost(transport: PackTransport, options: PackHostOptions = {}): PackHost {
  const { packId, containerId } = transport;
  const declared = options.declaredCapabilities;
  const capabilities: readonly PackCapability[] =
    declared === undefined
      ? transport.capabilities
      : transport.capabilities.filter((capability) => declared.includes(capability));
  const can = (capability: PackCapability): boolean => capabilities.includes(capability);
  const feature = (name: PackTransportFeature): boolean => transport.features.includes(name);
  const request = <K extends PackTransportRequest["method"]>(
    value: Extract<PackTransportRequest, { readonly method: K }>,
  ) => transport.request(value);

  const handles = new WeakMap<FileHandle, { readonly token: string; readonly writable: boolean }>();

  function handleFor(picked: PackTransportFileHandle, writable: boolean): FileHandle {
    const handle: FileHandle = {
      // A snapshot, as the desktop host gives: the size and mtime at the moment
      // the picker answered. Resizing a file does not rewrite this value.
      info: { name: picked.name, size: picked.size, mtimeMs: Date.now() },
      read: async () => {
        if (writable) {
          throw new Error("This file was opened for saving, so it has no contents to read.");
        }
        return request({ method: "files.readHandle", token: picked.token });
      },
      write: async (bytes) => {
        if (!writable) {
          throw new Error("This file was opened for reading, so it cannot be written.");
        }
        await request({ method: "files.writeHandle", token: picked.token, bytes });
      },
      close: async () => {
        handles.delete(handle);
        await request({ method: "files.closeHandle", token: picked.token });
      },
    };
    handles.set(handle, { token: picked.token, writable });
    return handle;
  }

  function tokenFor(handle: FileHandle): string {
    const issued = handles.get(handle);
    if (issued === undefined) {
      throw new Error("that file did not come from this host's picker");
    }
    return issued.token;
  }

  const documents: DocumentsService = !can("documents")
    ? refusingDocuments(packId)
    : {
        list: () => request({ method: "documents.list" }),
        create: (name) => request({ method: "documents.create", name }),
        open: (id) => request({ method: "documents.open", id }),
        save: (id, bytes) => request({ method: "documents.save", id, bytes }),
        remove: async (id) => {
          await request({ method: "documents.remove", id });
        },
      };

  if (can("documents") && feature("documents.reveal")) {
    documents.reveal = (id) => request({ method: "documents.reveal", id });
  }
  if (can("documents") && feature("documents.pendingChanges")) {
    documents.pendingChanges = () => request({ method: "documents.pendingChanges" });
  }
  if (can("documents") && feature("documents.watch")) {
    documents.onChanged = (listener) => {
      void request({ method: "documents.watch", listening: true }).catch(() => undefined);
      const off = transport.on("documents-changed", (ids) => listener(ids));
      return () => {
        off();
        void request({ method: "documents.watch", listening: false }).catch(() => undefined);
      };
    };
  }

  const files: FilesService = !can("files")
    ? refusingFiles(packId)
    : {
        list: (path) => request({ method: "files.list", ...(path === undefined ? {} : { path }) }),
        stat: (path) => request({ method: "files.stat", path }),
        mkdir: async (path) => {
          await request({ method: "files.mkdir", path });
        },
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
        rename: async (from, to) => {
          await request({ method: "files.rename", from, to });
        },
        remove: async (path, removeOptions) => {
          await request({
            method: "files.remove",
            path,
            ...(removeOptions?.recursive === undefined
              ? {}
              : { recursive: removeOptions.recursive }),
          });
        },
        backup: (path) => request({ method: "files.backup", path }),
        lock: async (path) => {
          const issued = await request({ method: "files.lock", path });
          return {
            path: issued.path,
            release: async () => {
              await request({ method: "files.unlock", token: issued.token });
            },
          };
        },
        pickOpen: async (filters = []) => {
          if (!feature("files.pickOpen")) throw featureSentence(packId, "a file picker");
          const picked = await request({ method: "files.pickOpen", filters });
          return picked === null ? null : handleFor(picked, false);
        },
        pickSave: async (suggestedName) => {
          if (!feature("files.pickSave")) throw featureSentence(packId, "a save destination");
          const picked = await request({ method: "files.pickSave", suggestedName });
          return picked === null ? null : handleFor(picked, true);
        },
        importFile: async (handle, name) => {
          if (!feature("files.importFile")) throw featureSentence(packId, "file import");
          return request({
            method: "files.importFile",
            token: tokenFor(handle),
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
    ? refusingRecents(packId)
    : {
        list: () => request({ method: "recents.list" }),
        forget: async (documentId) => {
          await request({ method: "recents.forget", documentId });
        },
      };

  const storage: KeyValueStore = !can("storage")
    ? refusingStorage(packId)
    : {
        get: (key) => request({ method: "storage.get", key }),
        set: async (key, value) => {
          await request({ method: "storage.set", key, value });
        },
        delete: async (key) => {
          await request({ method: "storage.delete", key });
        },
        keys: () => request({ method: "storage.keys" }),
      };

  const identity: IdentityService = !can("identity.pack")
    ? refusingIdentity(packId)
    : {
        pack: () => request({ method: "identity.pack" }),
        sign: (bytes) => request({ method: "identity.sign", bytes }),
      };

  const notifications: NotificationsService = !can("notifications")
    ? refusingNotifications(packId)
    : {
        permission: () => request({ method: "notifications.permission" }),
        request: () => request({ method: "notifications.request" }),
        schedule: (notification) => request({ method: "notifications.schedule", notification }),
        cancel: async (id) => {
          await request({ method: "notifications.cancel", id });
        },
        cancelAll: async () => {
          await request({ method: "notifications.cancelAll" });
        },
      };

  if (can("relay") && transport.relay === undefined) {
    throw new Error(
      `This transport claims the "relay" capability for ${packId} but supplies no relay service.`,
    );
  }
  if (can("commands") && transport.commands === undefined) {
    throw new Error(
      `This transport claims the "commands" capability for ${packId} but supplies no commands service.`,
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

  const host: PackHost = {
    packId,
    containerId,
    capabilities,
    supports: (capability) => capabilities.includes(capability),
    launch: () =>
      feature("launch")
        ? request({ method: "launch" })
        : Promise.reject(featureSentence(packId, "a launch context")),
    info: async () => transport.info,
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
            void request({ method: "setTitle", title }).catch((error: unknown) => {
              console.error(`Suite pack ${packId}: the host did not rename the tab`, error);
            });
          },
        }
      : {}),
    ...(feature("openExternal") && can("network")
      ? {
          openExternal: async (url: string) => {
            await request({ method: "openExternal", url });
          },
        }
      : {}),
    ...(feature("deepLink") && transport.onDeepLink !== undefined
      ? { onDeepLink: transport.onDeepLink }
      : {}),
    theme,
    lifecycle,
  };

  return host;
}

/**
 * Install the host as `window.suite`.
 *
 * The pack-side half of the install. A bootstrap calls this before the pack's
 * own script runs, so a pack's first `window.suite` read is the host's object.
 * `scope` is a parameter so a test asserts the assignment without a browser.
 */
export function installPackHost(host: PackHost, scope: unknown = globalThis): PackHost {
  if (typeof scope === "object" && scope !== null) {
    (scope as { suite?: PackHost }).suite = host;
  }
  return host;
}
