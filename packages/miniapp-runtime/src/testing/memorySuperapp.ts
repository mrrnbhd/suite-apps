import type { MiniappCapability } from "@suite/miniapp/capabilities";
import type {
  CommandProviderRequest,
  CommandProviderResponse,
} from "@suite/miniapp/contracts/commands";
import type { MenuSlotAction, MenuSlots } from "@suite/miniapp/contracts/menu-bar";
import type { MenuBarSuperappBridge } from "../menuBar.js";
import type {
  CommandRegistration,
  CommandsService,
  Disposable,
  DocumentRecord,
  FileEntry,
  FilesService,
  KeyValueStore,
  Lifecycle,
  MiniappIdentity,
  MiniappLaunchContext,
  NotificationOutcome,
  NotificationPermission,
  NotificationsService,
  ProjectedReminder,
  ProjectionDocument,
  ProjectionsService,
  RecentDocument,
  ScheduledNotification,
  SuperappFacts,
  SuperappServices,
  ThemeTokens,
} from "../services.js";
import {
  type MemoryDocuments,
  type MemoryFiles,
  type MemoryRecents,
  memoryDocuments,
  memoryFiles,
  memoryRecents,
} from "./fakeSuperapp.js";

/**
 * One in-memory `SuperappServices`: every service a miniapp can see, over plain memory.
 *
 * This is the workbench's superapp bridge. It is not a loose object a story fills
 * in: the return type is `SuperappServices`, so a service that changes in `services.ts`
 * fails this file rather than a story at render time. The doubles for document
 * bytes, the file picker and recents are the miniapp suites' existing ones
 * (`fakeSuperapp.ts`); this module adds the services those tests never needed —
 * storage, notifications, commands, projections, theme, lifecycle, identity and
 * the menu-bar bridge — and the superapp object that holds them.
 *
 * Nothing here touches Electron, Node, a DOM or React. A story, an MCP run and
 * a miniapp test can all drive the same superapp.
 */

/** Capabilities a superapp that serves every memory service advertises by default. */
export const MEMORY_SUPERAPP_CAPABILITIES: readonly MiniappCapability[] = [
  "documents",
  "files",
  "recents",
  "storage",
  "notifications",
  "network",
  "commands",
  "identity.miniapp",
];

export interface MemoryStorage extends KeyValueStore {
  /** The live value map, so a test or story can seed and read it. */
  readonly values: Map<string, string>;
}

export function memoryStorage(initial: Readonly<Record<string, string>> = {}): MemoryStorage {
  const values = new Map(Object.entries(initial));
  return {
    values,
    async get(key) {
      return values.get(key) ?? null;
    },
    async set(key, value) {
      values.set(key, value);
    },
    async delete(key) {
      values.delete(key);
    },
    async keys() {
      return [...values.keys()];
    },
  };
}

export interface MemoryNotifications extends NotificationsService {
  /** What `permission` and `request` answer. A story can change it before a press. */
  permissionValue: NotificationPermission;
  /** The notifications handed to `schedule`, in order. */
  readonly scheduled: ScheduledNotification[];
  readonly cancelled: string[];
  cancelAllCount: number;
}

export function memoryNotifications(
  permission: NotificationPermission = "granted",
): MemoryNotifications {
  const notifications: MemoryNotifications = {
    permissionValue: permission,
    scheduled: [],
    cancelled: [],
    cancelAllCount: 0,
    async permission() {
      return notifications.permissionValue;
    },
    async request() {
      return notifications.permissionValue;
    },
    async schedule(notification): Promise<NotificationOutcome> {
      if (notifications.permissionValue !== "granted") {
        return {
          ok: false,
          permission: notifications.permissionValue,
          reason: notifications.permissionValue === "denied" ? "denied" : "unsupported",
        };
      }
      notifications.scheduled.push(notification);
      return { ok: true, permission: "granted" };
    },
    async cancel(id) {
      notifications.cancelled.push(id);
      const index = notifications.scheduled.findIndex((row) => row.id === id);
      if (index >= 0) notifications.scheduled.splice(index, 1);
    },
    async cancelAll() {
      notifications.cancelAllCount += 1;
      notifications.scheduled.length = 0;
    },
  };
  return notifications;
}

export interface MemoryCommands extends CommandsService {
  /** Every registration the miniapp made, by id. */
  readonly registrations: Map<string, CommandRegistration>;
  /** Every provider entry the miniapp bound, by entry name. */
  readonly providers: Map<
    string,
    (request: CommandProviderRequest) => CommandProviderResponse | Promise<CommandProviderResponse>
  >;
  /** Command ids the superapp executed, in order. */
  readonly executed: string[];
  /** Provider requests the superapp made, in order. */
  readonly requests: Array<{
    readonly entry: string;
    readonly request: CommandProviderRequest;
  }>;
  /** Invoke one bound provider, the way the superapp's command channel does. */
  invoke(entry: string, request: CommandProviderRequest): Promise<CommandProviderResponse>;
}

export function memoryCommands(): MemoryCommands {
  const commands: MemoryCommands = {
    registrations: new Map(),
    providers: new Map(),
    executed: [],
    requests: [],
    register(command): Disposable {
      commands.registrations.set(command.id, command);
      return () => {
        commands.registrations.delete(command.id);
      };
    },
    async execute(id) {
      const command = commands.registrations.get(id);
      if (command === undefined) {
        throw new Error(`This superapp has no command "${id}".`);
      }
      commands.executed.push(id);
      await command.run();
    },
    provide(entry, handler): Disposable {
      commands.providers.set(entry, handler);
      return () => {
        commands.providers.delete(entry);
      };
    },
    async invoke(entry, request) {
      const handler = commands.providers.get(entry);
      if (handler === undefined) {
        throw new Error(`This miniapp bound no provider "${entry}".`);
      }
      commands.requests.push({ entry, request });
      return handler(request);
    },
  };
  return commands;
}

export interface MemoryProjections extends ProjectionsService {
  readonly handlers: Map<
    string,
    (document: ProjectionDocument) => Promise<readonly ProjectedReminder[]>
  >;
  /** Run one bound projection the way the superapp's scheduler does. */
  project(entry: string, document: ProjectionDocument): Promise<readonly ProjectedReminder[]>;
}

export function memoryProjections(): MemoryProjections {
  const projections: MemoryProjections = {
    handlers: new Map(),
    register(entry, handler): Disposable {
      projections.handlers.set(entry, handler);
      return () => {
        projections.handlers.delete(entry);
      };
    },
    async project(entry, document) {
      const handler = projections.handlers.get(entry);
      if (handler === undefined) {
        throw new Error(`This miniapp bound no projection "${entry}".`);
      }
      return handler(document);
    },
  };
  return projections;
}

export interface MemoryLifecycle extends Lifecycle {
  /** Deliver a suspend to every listener, awaiting the writes they return. */
  suspend(): Promise<void>;
  /** Deliver a resume to every listener. */
  resume(): void;
  /** Deliver a flush to every listener, awaiting the writes they return. */
  flush(): Promise<void>;
}

export function memoryLifecycle(): MemoryLifecycle {
  const suspendListeners = new Set<() => void | Promise<void>>();
  const resumeListeners = new Set<() => void>();
  const flushListeners = new Set<() => void | Promise<void>>();
  return {
    onSuspend(listener) {
      suspendListeners.add(listener);
      return () => suspendListeners.delete(listener);
    },
    onResume(listener) {
      resumeListeners.add(listener);
      return () => resumeListeners.delete(listener);
    },
    onFlush(listener) {
      flushListeners.add(listener);
      return () => flushListeners.delete(listener);
    },
    async suspend() {
      for (const listener of suspendListeners) await listener();
    },
    resume() {
      for (const listener of resumeListeners) listener();
    },
    async flush() {
      for (const listener of flushListeners) await listener();
    },
  };
}

export interface MemoryMenuBar extends MenuBarSuperappBridge {
  /** The last slots the miniapp published, or null before its first publish. */
  slots: MenuSlots | null;
  /** Every publish, in order, so a story or test can assert the sequence. */
  readonly published: MenuSlots[];
  /** Send a press to every subscriber, as the superapp's bar does. */
  press(action: MenuSlotAction): void;
}

export function memoryMenuBar(): MemoryMenuBar {
  const listeners = new Set<(action: MenuSlotAction) => void>();
  const menuBar: MemoryMenuBar = {
    slots: null,
    published: [],
    setSlots(slots) {
      menuBar.slots = slots;
      menuBar.published.push(slots);
    },
    onAction(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    press(action) {
      for (const listener of listeners) listener(action);
    },
  };
  return menuBar;
}

/** The miniapp's own identity, fixed so a story's keys never change between runs. */
export function memoryIdentity(miniappId = "canvas"): MiniappIdentity {
  return {
    publisherId: "suite",
    miniappId,
    algorithm: "Ed25519",
    publicKey: "bWVtb3J5LXB1YmxpYy1rZXk=",
    fingerprint: "aa:bb:cc:dd:ee:ff",
  };
}

export function memoryIdentityService(miniappId = "canvas"): {
  miniapp(): Promise<MiniappIdentity>;
  sign(bytes: Uint8Array): Promise<string>;
} {
  return {
    async miniapp() {
      return memoryIdentity(miniappId);
    },
    async sign(bytes) {
      // Not a real signature: a stable stand-in that still changes with the bytes.
      let total = 0;
      for (const byte of bytes) total = (total + byte) % 65_536;
      return `memory-signature-${String(total).padStart(5, "0")}`;
    },
  };
}

export function memoryTheme(
  scheme: "light" | "dark" = "light",
  density = "cozy",
  cssVariables: Readonly<Record<string, string>> = {},
): ThemeTokens {
  return { scheme, density, cssVariables };
}

/** A path's parent directory, `""` at the root. */
function parentOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/** The last segment of a path. */
function nameOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? path : path.slice(slash + 1);
}

/**
 * A path without its trailing slashes.
 *
 * A scan rather than `/\/+$/`: the regex backtracks on a long run of slashes, and a
 * document path is caller-supplied. The two loops in this file call it on every list and
 * recursive remove, so the cost has to stay linear.
 */
function withoutTrailingSlash(path: string): string {
  let end = path.length;
  while (end > 0 && path.charCodeAt(end - 1) === 47) end -= 1;
  return path.slice(0, end);
}

export interface MemoryFileTree extends FilesService {
  /** Files by relative path. The picker's write target is not here until it is imported. */
  readonly files: Map<string, Uint8Array>;
  /** Directories, including the root `""`. */
  readonly directories: Set<string>;
  /** Backup paths `backup` handed out, in order. */
  readonly backups: string[];
  /** Locks currently held, by path. */
  readonly locks: Set<string>;
  /** The person-consented pickers the miniapp sees. */
  readonly picker: MemoryFiles;
}

/**
 * The miniapp's own file root, in memory.
 *
 * Relative paths only, the same rules the desktop superapp enforces. The external
 * picker half reuses `memoryFiles`, so a story sees one file double rather than
 * two that disagree.
 */
export function memoryFileTree(initial: Readonly<Record<string, Uint8Array>> = {}): MemoryFileTree {
  const files = new Map(Object.entries(initial));
  const directories = new Set<string>([""]);
  const backups: string[] = [];
  const locks = new Set<string>();
  const picker = memoryFiles();

  function entryOf(path: string): FileEntry | null {
    if (directories.has(path)) {
      return { path, name: nameOf(path), kind: "directory", size: 0, mtimeMs: 1_000 };
    }
    const bytes = files.get(path);
    if (bytes === undefined) return null;
    return { path, name: nameOf(path), kind: "file", size: bytes.byteLength, mtimeMs: 1_000 };
  }

  const tree: MemoryFileTree = {
    files,
    directories,
    backups,
    locks,
    picker,
    async list(path = "") {
      const prefix = path === "" ? "" : `${withoutTrailingSlash(path)}/`;
      const seen = new Set<string>();
      const rows: FileEntry[] = [];
      for (const filePath of files.keys()) {
        if (!filePath.startsWith(prefix)) continue;
        const rest = filePath.slice(prefix.length);
        if (rest.includes("/")) {
          const directory = `${prefix}${rest.split("/")[0] ?? ""}`;
          if (!seen.has(directory)) {
            seen.add(directory);
            const entry = entryOf(directory);
            if (entry !== null) rows.push(entry);
          }
          continue;
        }
        const entry = entryOf(filePath);
        if (entry !== null && !seen.has(filePath)) {
          seen.add(filePath);
          rows.push(entry);
        }
      }
      return rows.sort((left, right) => left.name.localeCompare(right.name));
    },
    async stat(path) {
      return entryOf(path);
    },
    async mkdir(path) {
      let current = "";
      for (const part of path.split("/")) {
        current = current === "" ? part : `${current}/${part}`;
        directories.add(current);
      }
    },
    async read(path) {
      const bytes = files.get(path);
      if (bytes === undefined) throw new Error(`This superapp has no file "${path}".`);
      return new Uint8Array(bytes);
    },
    async write(path, bytes) {
      const parent = parentOf(path);
      if (parent !== "" && !directories.has(parent)) {
        throw new Error(`The directory "${parent}" does not exist.`);
      }
      files.set(path, new Uint8Array(bytes));
      const entry = entryOf(path);
      if (entry === null) throw new Error(`The file "${path}" could not be written.`);
      return entry;
    },
    async rename(from, to) {
      const bytes = files.get(from);
      if (bytes === undefined) throw new Error(`This superapp has no file "${from}".`);
      files.delete(from);
      files.set(to, bytes);
    },
    async remove(path, removeOptions) {
      if (files.delete(path)) return;
      if (!removeOptions?.recursive) {
        throw new Error(`This superapp has no file "${path}".`);
      }
      const prefix = `${withoutTrailingSlash(path)}/`;
      for (const filePath of [...files.keys()]) {
        if (filePath.startsWith(prefix)) files.delete(filePath);
      }
      for (const directory of [...directories]) {
        if (directory === path || directory.startsWith(prefix)) directories.delete(directory);
      }
    },
    async backup(path) {
      const bytes = files.get(path);
      if (bytes === undefined) throw new Error(`This superapp has no file "${path}".`);
      const target = `${path}.backup-${String(backups.length + 1)}`;
      files.set(target, new Uint8Array(bytes));
      backups.push(target);
      return target;
    },
    async lock(path) {
      if (!files.has(path)) throw new Error(`This superapp has no file "${path}".`);
      locks.add(path);
      return {
        path,
        release: async () => {
          locks.delete(path);
        },
      };
    },
    async pickOpen(filters) {
      return (await picker.pickOpen?.(filters)) ?? null;
    },
    async pickSave(suggestedName) {
      return (await picker.pickSave?.(suggestedName)) ?? null;
    },
    async importFile(handle, name) {
      const target = name ?? handle.info.name;
      await tree.write(target, await handle.read());
      const entry = entryOf(target);
      if (entry === null) throw new Error(`The file "${target}" was not imported.`);
      return entry;
    },
    async importFolder(destination) {
      return (await picker.importFolder?.(destination)) ?? null;
    },
  };
  return tree;
}

export interface MemorySuperappServicesOptions {
  readonly miniappId?: string;
  readonly containerId?: string;
  readonly superappId?: string;
  readonly superappName?: string;
  readonly platform?: string;
  readonly capabilities?: readonly MiniappCapability[];
  readonly documents?: MemoryDocuments;
  readonly files?: FilesService;
  readonly recents?: MemoryRecents;
  readonly storage?: MemoryStorage;
  readonly notifications?: MemoryNotifications;
  readonly commands?: MemoryCommands;
  readonly projections?: MemoryProjections;
  readonly theme?: ThemeTokens;
  readonly lifecycle?: MemoryLifecycle;
  readonly menuBar?: MemoryMenuBar;
  readonly launch?: MiniappLaunchContext;
}

/** The superapp every service serves, narrowed to the doubles a story can inspect. */
export interface MemorySuperappServices extends SuperappServices {
  readonly documents: MemoryDocuments;
  readonly files: FilesService;
  readonly recents: MemoryRecents;
  readonly storage: MemoryStorage;
  readonly notifications: MemoryNotifications;
  readonly commands: MemoryCommands;
  readonly projections: MemoryProjections;
  readonly lifecycle: MemoryLifecycle;
  readonly theme: ThemeTokens;
  readonly menuBar: MemoryMenuBar;
  /** Present on this superapp, so a story never has to ask whether chrome can be renamed. */
  setTitle(title: string): void;
  /** Present on this superapp, because it advertises the `network` capability. */
  openExternal(url: string): Promise<void>;
  /** Present on this superapp, so a route can be delivered in a story. */
  onDeepLink(listener: (url: string) => void): Disposable;
  /** Every title the miniapp asked the superapp to show, in order. */
  readonly titles: string[];
  /** Every URL the miniapp asked the superapp to open, in order. */
  readonly external: string[];
  /** Every deep link the superapp routed to this tab, in order. */
  readonly deepLinks: string[];
  /** Deliver a link to every `onDeepLink` listener, as the superapp does. */
  routeDeepLink(url: string): void;
}

export function createMemorySuperappServices(
  options: MemorySuperappServicesOptions = {},
): MemorySuperappServices {
  const miniappId = options.miniappId ?? "canvas";
  const containerId = options.containerId ?? "workbench";
  const superappId = options.superappId ?? "workbench";
  const superappName = options.superappName ?? "Suite Workbench";
  const capabilities: readonly MiniappCapability[] =
    options.capabilities ?? MEMORY_SUPERAPP_CAPABILITIES;
  const documents = options.documents ?? memoryDocuments();
  const files = options.files ?? memoryFileTree();
  const recents = options.recents ?? memoryRecents();
  const storage = options.storage ?? memoryStorage();
  const notifications = options.notifications ?? memoryNotifications();
  const commands = options.commands ?? memoryCommands();
  const projections = options.projections ?? memoryProjections();
  const theme = options.theme ?? memoryTheme();
  const lifecycle = options.lifecycle ?? memoryLifecycle();
  const menuBar = options.menuBar ?? memoryMenuBar();
  const titles: string[] = [];
  const external: string[] = [];
  const deepLinks: string[] = [];
  const deepLinkListeners = new Set<(url: string) => void>();
  const can = (capability: MiniappCapability): boolean => capabilities.includes(capability);

  const superapp: MemorySuperappServices = {
    miniappId,
    containerId,
    capabilities,
    supports: can,
    async launch() {
      return options.launch ?? { kind: "launcher" };
    },
    async info(): Promise<SuperappFacts> {
      return {
        id: superappId,
        name: superappName,
        containerId,
        platform: options.platform ?? "workbench",
        capabilities,
      };
    },
    documents,
    files,
    recents,
    storage,
    identity: memoryIdentityService(miniappId),
    notifications,
    commands,
    projections,
    theme,
    lifecycle,
    menuBar,
    setTitle(title) {
      titles.push(title);
    },
    async openExternal(url) {
      external.push(url);
    },
    onDeepLink(listener) {
      deepLinkListeners.add(listener);
      return () => {
        deepLinkListeners.delete(listener);
      };
    },
    titles,
    external,
    deepLinks,
    routeDeepLink(url) {
      deepLinks.push(url);
      for (const listener of deepLinkListeners) listener(url);
    },
  };
  return superapp;
}

/** A recent row a story can seed, keeping the shape the superapp owns. */
export function memoryRecent(
  miniappId: string,
  documentId: string,
  name: string,
  openedAt = 1_795_600_000_000,
): RecentDocument {
  return { miniappId, documentId, name, openedAt };
}

/** A document record a story can hand to `documents.open` without a save first. */
export function memoryDocumentRecord(id: string, bytes: Uint8Array, name = id): DocumentRecord {
  return { id, name, size: bytes.byteLength, updatedAt: 1_795_600_000_000, bytes };
}
