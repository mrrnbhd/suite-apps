import type { FileHandle, FilesService, RelayService } from "@suite/miniapp-runtime";
import type { SyncStatus } from "@suite/miniapp-runtime/relay";
import { storePaths, SyncStoreName } from "@suite/miniapp-runtime/relay";
import type { RelayWebSocketFactory } from "@suite/sync";
import { Effect, Result, Schema } from "effect";

import { packStoreFiles } from "./files.js";
import { createPackSyncService, type PackSyncService } from "./service.js";

/**
 * The sync doors the renderer already calls, over this pack's own service.
 *
 * The renderer was written against an Electron preload: `syncStatus`, `syncEnable`, `syncJoin`
 * and a handful of pushes. A pack is another host, not another app mode, so this adapter
 * implements that same seam over the host's relay service and the pack's files. The dialog,
 * the title pill and the store are untouched.
 *
 * Every call is scoped to the workspace that is open now. A pack has one document per page,
 * and a reload is the only way that changes, so the service is made lazily and replaced when
 * the id changes. No key, contact or relay pin is kept in `localStorage`: the shared stores
 * write them through `files`.
 */

export interface PackSyncInfo {
  readonly workspaceId: string | null;
  readonly deviceId: string;
  /**
   * What sync is doing, in the shared lifecycle's own vocabulary.
   *
   * The union is `@suite/miniapp-runtime`'s `SyncStatus`, not a second copy of
   * it: the renderer reads the same seven states the relay lifecycle publishes,
   * so a state the lifecycle adds is a compile error here rather than a state the
   * dialog silently cannot show.
   */
  readonly status: SyncStatus;
  /**
   * A sync record exists but this build could not read it, so sync did not start.
   *
   * This is the one fact the renderer needs in order to say the right thing: a workspace whose
   * group cannot be read may well be shared, and "Nobody else has a copy" would be a claim
   * about the workspace made from a failed read. Which record it is also decides the one
   * action offered, so the name travels rather than a generic "something".
   */
  readonly unreadable?: {
    readonly store: SyncStoreName;
    /** The sentence the store wrote, for a log or a curl-up detail. */
    readonly message: string;
    /**
     * Whether the bytes exist but did not decode.
     *
     * A real I/O or permission failure is just as unknown, so the pill must not claim the
     * workspace is local, but moving the record aside cannot fix a refused read. Only a
     * corrupt record offers the quarantine action.
     */
    readonly corrupt: boolean;
  };
  readonly members: readonly {
    readonly deviceId: string;
    readonly name: string;
    readonly role: "owner" | "editor" | "viewer";
  }[];
  readonly friendCode: string;
  readonly friendLink?: string | undefined;
  readonly contacts: readonly {
    readonly code: string;
    readonly name: string;
    readonly deviceId?: string | undefined;
    readonly publicKey?: string | undefined;
    readonly addedAt: string;
    readonly lastSeenAt?: string | undefined;
    readonly trusted: boolean;
  }[];
  readonly fingerprint?: string | null | undefined;
  readonly relayUrl?: string | null | undefined;
  readonly kit?: "made" | "declined" | null | undefined;
  readonly sinceOpened?: {
    readonly openedAt: string;
    readonly updates: number;
    readonly lastSyncedAt: string | null;
  } | null | undefined;
  readonly problem?: string | undefined;
}

export type PackKitImportResult =
  | { readonly ok: true; readonly status: PackSyncInfo }
  | { readonly ok: false; readonly reason: "cancelled" }
  | { readonly ok: false; readonly reason: "passphrase"; readonly path: string }
  | { readonly ok: false; readonly reason: "message"; readonly message: string };

export interface PackSyncAdapterOptions {
  /** The pack's own root. Absent when the host did not grant `files`. */
  readonly files: FilesService | undefined;
  /** The host's relay service. Absent when it did not grant `relay`. */
  readonly relay: RelayService | undefined;
  /** The workspace this page has open, or null on the launcher. */
  readonly workspaceId: () => string | null;
  readonly deviceName?: string;
  /** Test seam: a socket the suite drives instead of the host relay. */
  readonly webSocket?: RelayWebSocketFactory;
  readonly now?: () => Date;
}

const HUB_UNKNOWN = { running: false, address: null, scope: "loopback" } as const;

/**
 * Which sync record a read failed on, when the failure says.
 *
 * The store's failure is a tagged value, so this reads the tag rather than matching a sentence.
 * A failure that is not a `SyncStoreError` (a socket refusing, a codec defect) is not a record
 * on disk. A read failure of either kind is worth reporting: an I/O error means the same
 * question could not be answered, even though only corrupted bytes can be moved aside.
 */
function unreadableRecordOf(
  error: unknown,
): { readonly store: SyncStoreName; readonly message: string; readonly corrupt: boolean } | null {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as {
    readonly _tag?: unknown;
    readonly store?: unknown;
    readonly operation?: unknown;
    readonly corrupt?: unknown;
    readonly message?: unknown;
  };
  if (candidate._tag !== "SyncStoreError" || candidate.operation !== "read") return null;
  // A malformed store name must stop here: it is passed to `storePaths`, whose switch has no
  // default, so an unknown value would become an undefined path list rather than a refusal.
  if (!Schema.is(SyncStoreName)(candidate.store)) return null;
  if (typeof candidate.message !== "string") return null;
  return {
    store: candidate.store,
    message: candidate.message,
    corrupt: candidate.corrupt === true,
  };
}

export function createPackSyncAdapter(options: PackSyncAdapterOptions) {
  let service: PackSyncService | null = null;
  let serviceWorkspace: string | null = null;
  let serviceProblem: string | null = null;
  let unreadable: PackSyncInfo["unreadable"] = undefined;
  let openedAt = new Date().toISOString();
  let updates = 0;
  let lastSyncedAt: string | null = null;

  const incoming = new Set<(update: number[]) => void>();
  const changed = new Set<(info: PackSyncInfo) => void>();
  const snapshotWanted = new Set<() => void>();
  const presenceIncoming = new Set<(update: number[]) => void>();

  /** A handle the file picker already handed over, for the passphrase retry. */
  const kitHandles = new Map<string, FileHandle>();
  let kitTokens = 0;

  const off = (problem?: string): PackSyncInfo => ({
    workspaceId: options.workspaceId(),
    deviceId: "",
    status: { state: "off" },
    members: [],
    friendCode: "",
    contacts: [],
    fingerprint: null,
    relayUrl: null,
    kit: null,
    sinceOpened: null,
    ...(unreadable === undefined ? {} : { unreadable }),
    ...(problem === undefined ? {} : { problem }),
  });

  async function info(
    current: PackSyncService | null,
    status?: PackSyncInfo["status"],
  ): Promise<PackSyncInfo> {
    if (current === null) return off(serviceProblem ?? undefined);
    const open = status ?? current.status();
    const persistedKit = await current.kit();
    return {
      workspaceId: serviceWorkspace,
      deviceId: current.identity().deviceId,
      status: open,
      members: current.members(),
      friendCode: current.friendCode(),
      friendLink: current.friendLink(),
      contacts: current.contacts(),
      fingerprint: current.relayFingerprint(),
      relayUrl: current.relayUrl(),
      kit: persistedKit,
      sinceOpened:
        lastSyncedAt === null ? null : { openedAt, updates, lastSyncedAt },
    } satisfies PackSyncInfo;
  }

  /**
   * Build the service over this pack's stores, keeping a refusal rather than rejecting with it.
   *
   * `createPackSyncService` reads every record before it hands anything back, so a damaged one
   * throws before there is a service to ask. The result is a value here so the boot has one
   * sentence to show and one record to name, instead of an unhandled rejection per call.
   */
  function openService(workspace: string, files: FilesService, relay: RelayService) {
    return Effect.runPromise(
      Effect.result(
        Effect.tryPromise({
          try: () =>
            createPackSyncService({
              files: packStoreFiles(files),
              workspaceId: workspace,
              relay,
              deviceName: options.deviceName ?? "Suite Canvas",
              ...(options.webSocket === undefined ? {} : { webSocket: options.webSocket }),
              ...(options.now === undefined ? {} : { now: options.now }),
            }),
          catch: (cause) => cause,
        }),
      ),
    );
  }

  /**
   * Move the one record that failed to read aside, then try again from a clean start.
   *
   * Quarantine, not delete. The group file *is* the membership and the cursor is what stops a
   * replay, so removing them is the silent drop the strict rule exists to prevent — a button
   * that destroys the damaged workspace looks deliberate and is unrecoverable. The bytes are
   * kept beside the original under a `.corrupt-<timestamp>` name, the same route
   * `@suite/superapp-runtime`'s consent record takes, so a person can hand them to a report.
   *
   * Written as an Effect so the move and the rebuild compose; the `quarantineRecord` door below
   * is the `Promise` edge this adapter's callers already await.
   */
  function dropRecord(store: SyncStoreName): Promise<PackSyncInfo> {
    return Effect.gen(function* (): Effect.gen.Return<PackSyncInfo> {
      const workspace = options.workspaceId();
      const files = options.files;
      if (workspace === null || files === undefined) return off(serviceProblem ?? undefined);
      if (unreadable === undefined || unreadable.store !== store) {
        return off(serviceProblem ?? "That sync record is not the one that failed to read.");
      }
      if (!unreadable.corrupt) {
        return off("Only a damaged record can be moved aside.");
      }

      const closing = service;
      service = null;
      yield* Effect.promise(() => (closing === null ? Promise.resolve() : closing.dispose()));
      // Every file the record owns moves, so quarantining a group cannot leave its ownership
      // marker behind to let this device claim a group it no longer started.
      //
      // `toISOString()` is not a filename: it contains `:` and the desktop apps write these
      // through `node:fs`, where Windows refuses that character. Milliseconds are unique enough
      // to tell two attempts apart and safe on every filesystem we support.
      const stamp = String((options.now === undefined ? new Date() : options.now()).getTime());
      const paths = storePaths(store, workspace);
      const port = packStoreFiles(files);
      // Read and copy every file before removing any. A copy that fails then leaves the record
      // exactly where it was. Copying and removing one file at a time could remove the group and
      // leave its ownership marker behind; copying first makes the move all-or-nothing.
      //
      // `port.read` answers `null` for a file that is not there and rejects for a real I/O or
      // permission failure. Only the first means there is nothing to preserve; the second must
      // abort the move rather than leave half a record behind.
      const kept = yield* Effect.result(
        Effect.forEach(paths, (path) =>
          Effect.tryPromise({
            try: () => port.read(path),
            catch: (cause) => cause,
          }).pipe(Effect.map((bytes) => (bytes === null ? null : { path, bytes }))),
        ),
      );
      const failed = (cause: unknown): PackSyncInfo =>
        off(
          cause instanceof Error && cause.message.length > 0
            ? cause.message
            : "That record could not be moved aside.",
        );
      if (Result.isFailure(kept)) return failed(kept.failure);
      const copies = kept.success.filter((entry) => entry !== null);
      const written = yield* Effect.result(
        Effect.forEach(copies, (entry) =>
          Effect.tryPromise({
            try: () => port.write(`${entry.path}.corrupt-${stamp}`, entry.bytes),
            catch: (cause) => cause,
          }),
        ),
      );
      if (Result.isFailure(written)) return failed(written.failure);
      // The marker is removed first, so a failed removal leaves the group present without a
      // claim of ownership. Removing the group first could leave the marker alone, which is the
      // state that lets this device claim a group it no longer holds.
      // No `port.remove` here: its contract swallows a failed remove, and a move that did not
      // remove the original must be reported rather than looked like a success.
      const removed = yield* Effect.result(
        Effect.forEach(
          [...copies].reverse(),
          (entry) =>
            Effect.tryPromise({
              try: () => files.remove(entry.path),
              catch: (cause) => cause,
            }),
          { concurrency: 1 },
        ),
      );
      if (Result.isFailure(removed)) return failed(removed.failure);
      unreadable = undefined;
      serviceProblem = null;
      const current = yield* Effect.promise(() => ensure());
      const answer = yield* Effect.promise(() => info(current));
      return answer;
    }).pipe(Effect.runPromise);
  }

  /** Tell every listener what changed, once, from one snapshot. */
  function announce(current: PackSyncService | null): void {
    void info(current).then((next) => {
      for (const listener of changed) listener(next);
    });
  }

  async function ensure(): Promise<PackSyncService | null> {
    const workspace = options.workspaceId();
    if (workspace === null) return null;
    if (service !== null && serviceWorkspace === workspace) return service;

    await service?.dispose();
    service = null;
    serviceWorkspace = workspace;
    serviceProblem = null;
    unreadable = undefined;
    openedAt = new Date().toISOString();
    updates = 0;
    lastSyncedAt = null;

    const files = options.files;
    if (files === undefined) {
      serviceProblem = "This host has no file service, so a sync key cannot be kept.";
      return null;
    }
    const relay = options.relay;
    if (relay === undefined) {
      serviceProblem = "This host cannot open a relay connection, so sync is unavailable here.";
      return null;
    }

    // A store that refuses is a sentence in the dialog, not an unhandled rejection per boot
    // and per publish. `createPackSyncService` reads every record before it returns, so a
    // damaged one used to reject here with nothing catching it: every caller saw `null` and
    // the person saw a title pill that said local. Catching it is what makes the strict rule
    // survivable: the failure still refuses to start, it just says so.
    const opening = await openService(workspace, files, relay);
    if (Result.isFailure(opening)) {
      const record = unreadableRecordOf(opening.failure);
      serviceProblem =
        opening.failure instanceof Error && opening.failure.message.length > 0
          ? opening.failure.message
          : "Sync could not be started.";
      if (record !== null) unreadable = record;
      return null;
    }
    const created = opening.success;
    created.onUpdate((update) => {
      updates += 1;
      for (const listener of incoming) listener(Array.from(update));
    });
    created.onStatus((status) => {
      if (status.state === "syncing") lastSyncedAt = new Date().toISOString();
      announce(created);
    });
    created.onMembers(() => announce(created));
    created.onJoinedByAnother(() => {
      for (const listener of snapshotWanted) listener();
    });
    created.onPresence((update) => {
      for (const listener of presenceIncoming) listener(Array.from(update));
    });
    // A join that was still waiting when the page closed picks itself up here.
    void created.resume();
    service = created;
    return created;
  }

  async function run(
    work: (current: PackSyncService) => Promise<PackSyncInfo["status"] | void>,
    problemOf: (error: unknown) => string,
  ): Promise<PackSyncInfo> {
    const current = await ensure();
    if (current === null) return off(serviceProblem ?? undefined);
    try {
      const status = await work(current);
      return await info(current, status === undefined ? undefined : status);
    } catch (error) {
      return { ...(await info(current)), problem: problemOf(error) };
    }
  }

  return {
    enabled: options.relay !== undefined,

    async status(): Promise<PackSyncInfo> {
      return info(await ensure());
    },

    /**
     * Drop one sync record this build could not read, so sync can start again.
     *
     * The strict rule is only survivable if the door exists: a person is not going to hand-delete
     * a file in a directory they never see, and telling them to is not a door. Only a record the
     * adapter has itself reported as corrupt can be cleared here, so this cannot be used to wipe
     * a group that merely failed to connect, and the answer is the fresh status either way.
     */
    quarantineRecord(store: SyncStoreName): Promise<PackSyncInfo> {
      return dropRecord(store);
    },

    async enable(url: string, fingerprint?: string): Promise<PackSyncInfo> {
      return run(
        (current) => current.connect(url, fingerprint),
        (error) => sentence(error, "Sync could not be started."),
      );
    },

    async disable(): Promise<PackSyncInfo> {
      return run(
        async (current) => {
          await current.disconnect();
        },
        (error) => sentence(error, "Sync could not be stopped."),
      );
    },

    async publish(update: number[]): Promise<void> {
      const current = await ensure();
      await current?.publish(Uint8Array.from(update));
    },

    async invite(role: "editor" | "viewer"): Promise<string | null> {
      const current = await ensure();
      if (current === null) return null;
      return current.createInvite(role);
    },

    async join(link: string, fingerprint?: string): Promise<PackSyncInfo> {
      return run(
        (current) => current.join(link, fingerprint),
        (error) => sentence(error, "That invitation could not be used."),
      );
    },

    async addContact(input: {
      code: string;
      name: string;
      publicKey?: string;
    }): Promise<PackSyncInfo> {
      return run(
        async (current) => {
          await current.addContact(
            input.publicKey === undefined
              ? { code: input.code, name: input.name }
              : { code: input.code, name: input.name, publicKey: input.publicKey },
          );
        },
        (error) => sentence(error, "That contact could not be added."),
      );
    },

    async removeContact(code: string): Promise<PackSyncInfo> {
      return run(
        async (current) => {
          await current.removeContact(code);
        },
        (error) => sentence(error, "That contact could not be removed."),
      );
    },

    async remove(deviceId: string): Promise<PackSyncInfo> {
      return run(
        async (current) => {
          await current.removeDevice(deviceId);
        },
        (error) => sentence(error, "That device could not be removed."),
      );
    },

    async presence(update: number[]): Promise<void> {
      const current = await ensure();
      await current?.presence(Uint8Array.from(update));
    },

    async exportKit(passphrase: string | null): Promise<string | null> {
      const current = await ensure();
      if (current === null) throw new Error(serviceProblem ?? "No workspace is open.");
      if (options.files?.pickSave === undefined) {
        throw new Error("This host has no save picker, so a recovery file cannot be written.");
      }
      const bytes = await current.exportKit(passphrase);
      const handle = await options.files.pickSave("suite-way-back-in.json");
      if (handle === null) return null;
      try {
        await handle.write(bytes);
      } finally {
        await handle.close();
      }
      await current.noteKit("made", (passphrase ?? "").trim().length > 0);
      announce(current);
      return handle.info.name;
    },

    async importKit(request: {
      path?: string;
      passphrase?: string;
    }): Promise<PackKitImportResult> {
      const files = options.files;
      if (files?.pickOpen === undefined) {
        return {
          ok: false,
          reason: "message",
          message: "This host has no file picker, so a recovery file cannot be opened.",
        };
      }
      const current = await ensure();
      if (current === null) {
        return { ok: false, reason: "message", message: serviceProblem ?? "No workspace is open." };
      }

      let token = typeof request.path === "string" ? request.path : null;
      let handle = token === null ? null : (kitHandles.get(token) ?? null);
      if (handle === null) {
        handle = await files.pickOpen();
        if (handle === null) return { ok: false, reason: "cancelled" };
        token = `pack-kit-${(kitTokens += 1)}`;
        kitHandles.set(token, handle);
      }

      try {
        const bytes = await handle.read();
        await current.importKit(bytes, request.passphrase ?? null);
      } catch (error) {
        const message = sentence(error, "That file could not be opened.");
        if (/passphrase/iu.test(message) && token !== null) {
          // Keep the handle: the next call is the same file with the word that opens it.
          return { ok: false, reason: "passphrase", path: token };
        }
        kitHandles.delete(token ?? "");
        await handle.close();
        return { ok: false, reason: "message", message };
      }

      kitHandles.delete(token ?? "");
      await handle.close();
      return { ok: true, status: await info(current) };
    },

    async declineKit(): Promise<void> {
      const current = await ensure();
      if (current === null) return;
      await current.noteKit("declined", false);
      announce(current);
    },

    async hub(): Promise<typeof HUB_UNKNOWN | null> {
      // A pack receives frames, not the host's tray: the address and pin are typed or pasted
      // from what Suite Desk shows. Saying "not running" would be a claim this side cannot make.
      return HUB_UNKNOWN;
    },

    /** The pushes the renderer's store subscribes to. */
    onIncoming(listener: (update: number[]) => void): void {
      incoming.add(listener);
    },
    onChanged(listener: (info: PackSyncInfo) => void): void {
      changed.add(listener);
    },
    onSnapshotWanted(listener: () => void): void {
      snapshotWanted.add(listener);
    },
    onPresence(listener: (update: number[]) => void): void {
      presenceIncoming.add(listener);
    },

    async dispose(): Promise<void> {
      await service?.dispose();
      service = null;
      serviceWorkspace = null;
      for (const handle of kitHandles.values()) await handle.close();
      kitHandles.clear();
    },
  };
}

export type PackSyncAdapter = ReturnType<typeof createPackSyncAdapter>;

/**
 * The names the renderer already calls, bound to this adapter.
 *
 * A pack that did not declare `relay` shows none of these, which is what makes the title pill
 * say local rather than offering a door the host would refuse.
 */
export function packSyncBridge(adapter: PackSyncAdapter) {
  return {
    syncStatus: () => adapter.status(),
    syncEnable: (url: string, fingerprint?: string) => adapter.enable(url, fingerprint),
    syncDisable: () => adapter.disable(),
    syncPublish: (update: number[]) => adapter.publish(update),
    syncInvite: (role: "editor" | "viewer") => adapter.invite(role),
    syncJoin: (link: string, fingerprint?: string) => adapter.join(link, fingerprint),
    syncAddContact: (input: { code: string; name: string; publicKey?: string }) =>
      adapter.addContact(input),
    syncRemoveContact: (code: string) => adapter.removeContact(code),
    onSyncIncoming: (listener: (update: number[]) => void) => adapter.onIncoming(listener),
    onSyncChanged: (listener: (info: PackSyncInfo) => void) => adapter.onChanged(listener),
    onSyncSnapshotWanted: (listener: () => void) => adapter.onSnapshotWanted(listener),
    syncPresence: (update: number[]) => adapter.presence(update),
    onSyncPresence: (listener: (update: number[]) => void) => adapter.onPresence(listener),
    syncRemove: (deviceId: string) => adapter.remove(deviceId),
    syncExportKit: (passphrase: string | null) => adapter.exportKit(passphrase),
    syncImportKit: (request: { path?: string; passphrase?: string }) => adapter.importKit(request),
    syncDeclineKit: () => adapter.declineKit(),
    syncHub: () => adapter.hub(),
    syncQuarantineRecord: (store: SyncStoreName) => adapter.quarantineRecord(store),
  };
}

function sentence(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0 ? error.message : fallback;
}
