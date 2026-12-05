import type {
  DocumentRecord,
  DocumentSummary,
  FileEntry,
  MiniappLaunchContext,
  MiniappTransport,
  MiniappTransportEvent,
  MiniappTransportEvents,
  MiniappTransportFeature,
  MiniappTransportFileHandle,
  MiniappTransportLock,
  MiniappTransportReplies,
  MiniappTransportRequest,
  RecentDocument,
  SuperappFacts,
} from "@suite/miniapp-runtime";
import {
  createFrameChannel,
  fromBase64,
  MAX_FRAME_BYTES,
  type MiniappCapability,
  toBase64,
} from "../contract/index.js";
import type { MiniappBootstrapContext } from "./miniappContext.js";

/**
 * Go's transport: `window.suite` over the frame protocol.
 *
 * A miniapp runs in an iframe, so the shell's objects are in another realm. Every
 * service call becomes one `suite.frame.v1` request, and the shell's existing
 * bridge answers it. This module is the only place the miniapp-runtime shapes are
 * mapped onto that wire; `createSuperappServices` above it knows none of them.
 *
 * The frame protocol carries documents as bytes and files as base64. That is a
 * file-format decision the bridge already made, not something this layer hides.
 */

interface GoDocumentSummary {
  readonly id: string;
  readonly moduleId: string;
  readonly name: string;
  readonly title: string;
  readonly savedAt: number;
}

interface GoDocumentRecord extends GoDocumentSummary {
  readonly bytes: Uint8Array;
}

function summaryOf(row: GoDocumentSummary): DocumentSummary {
  // Go's summary carries a title and a save time, not a size; the miniapp contract
  // reads `updatedAt`, and a document's size is only known once it is open.
  return { id: row.id, name: row.name, size: 0, updatedAt: row.savedAt };
}

function recordOf(row: GoDocumentRecord): DocumentRecord {
  return {
    id: row.id,
    name: row.name,
    size: row.bytes.byteLength,
    updatedAt: row.savedAt,
    bytes: row.bytes,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringField(value: unknown, key: string): string | null {
  if (!isRecord(value)) return null;
  const field = value[key];
  return typeof field === "string" ? field : null;
}

function entryOf(value: unknown): FileEntry | null {
  if (!isRecord(value)) return null;
  const kind = value.kind;
  if (kind !== "file" && kind !== "directory") return null;
  if (
    typeof value.path !== "string" ||
    typeof value.name !== "string" ||
    typeof value.size !== "number" ||
    typeof value.mtimeMs !== "number"
  ) {
    return null;
  }
  return {
    path: value.path,
    name: value.name,
    kind,
    size: value.size,
    mtimeMs: value.mtimeMs,
  };
}

interface PickedHandle {
  readonly name: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array | null;
}

type AnyListener = (payload: unknown) => void;

/**
 * Copy before a transfer.
 *
 * `createFrameChannel` posts `bytes.buffer` as a transfer list, which detaches
 * the caller's buffer. A view over a larger buffer would also send more than
 * the caller asked for. The channel superapp copies for the same reason; this is
 * the transport's half of that rule.
 */
function transferable(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength > MAX_FRAME_BYTES) {
    throw new Error(
      `this document is ${bytes.byteLength} bytes; the frame bridge carries at most ${MAX_FRAME_BYTES}`,
    );
  }
  return new Uint8Array(bytes);
}

export interface GoMiniappTransportOptions {
  readonly context: MiniappBootstrapContext;
  /** Injected by a test; production is `window.parent`. */
  readonly parent?: Window;
}

/**
 * Build the transport the bootstrap installs.
 *
 * The capability list is what the *superapp* serves. `createSuperappServices` narrows it
 * with the manifest, so this layer never has to know what the miniapp declared.
 */
export function createGoMiniappTransport(options: GoMiniappTransportOptions): MiniappTransport {
  const { context } = options;
  const channel = createFrameChannel(
    options.parent === undefined ? {} : { parent: options.parent },
  );
  const picked = new Map<string, PickedHandle>();
  const saveTokens = new Set<string>();
  const listeners = new Map<MiniappTransportEvent, Set<AnyListener>>();

  function emit<E extends MiniappTransportEvent>(
    event: E,
    payload: MiniappTransportEvents[E],
  ): void {
    for (const listener of [...(listeners.get(event) ?? [])]) listener(payload);
  }

  channel.onFlush(() => emit("flush", undefined));

  // A miniapp's own document is written at the boundaries its realm can see. The
  // shell also sends a flush control; these are the two the browser guarantees
  // even when the shell is tearing the frame down.
  const view = globalThis as { document?: Document };
  const onVisibility = (): void => {
    const target = view.document;
    if (target?.visibilityState === "hidden") emit("suspend", undefined);
    else emit("resume", undefined);
  };
  const onPageHide = (): void => emit("suspend", undefined);
  view.document?.addEventListener("visibilitychange", onVisibility);
  globalThis.addEventListener?.("pagehide", onPageHide);

  const features: MiniappTransportFeature[] = [
    "launch",
    "setTitle",
    "files.pickOpen",
    "files.pickSave",
    "files.importFile",
    "files.importFolder",
  ];
  if (context.capabilities.includes("network")) features.push("openExternal");

  const info: SuperappFacts = {
    id: context.miniappId,
    name: context.miniappName,
    containerId: context.containerId,
    platform: context.platform,
    capabilities: context.capabilities as readonly MiniappCapability[],
  };

  async function perform(request: MiniappTransportRequest): Promise<unknown> {
    switch (request.method) {
      case "launch":
        return channel.send({ method: "launch" }) as Promise<MiniappLaunchContext>;

      case "documents.list": {
        // Always narrowed to this miniapp: the frame bridge would otherwise answer
        // with every module's summaries, which is the bug a miniapp then acts on.
        const rows = (await channel.send({
          method: "documents.list",
          moduleId: context.miniappId,
        })) as GoDocumentSummary[];
        return rows.map(summaryOf);
      }

      case "documents.create": {
        const row = (await channel.send({
          method: "documents.create",
          name: request.name,
        })) as GoDocumentRecord;
        return summaryOf(row);
      }

      case "documents.open": {
        const row = (await channel.send({
          method: "documents.open",
          id: request.id,
        })) as GoDocumentRecord | Record<string, never>;
        return row.bytes === undefined ? null : recordOf(row as GoDocumentRecord);
      }

      case "documents.save": {
        const row = (await channel.send(
          {
            method: "documents.save",
            id: request.id,
            ...(request.title === undefined ? {} : { title: request.title }),
          },
          undefined,
          transferable(request.bytes),
        )) as GoDocumentSummary;
        return summaryOf(row);
      }

      case "documents.remove":
        await channel.send({ method: "documents.remove", id: request.id });
        return null;

      case "documents.reveal":
      case "documents.pendingChanges":
      case "documents.watch":
        // The frame bridge has no file manager, no change scan and no watcher,
        // so these features are not advertised and a miniapp never reaches here.
        throw new Error("This superapp does not reveal, watch or report document changes.");

      case "recents.list": {
        const rows = (await channel.send({ method: "recents.list" })) as readonly RecentDocument[];
        return rows;
      }

      case "recents.forget":
        await channel.send({ method: "recents.forget", documentId: request.documentId });
        return null;

      case "storage.get":
        return channel.send({ method: "storage.get", key: request.key });

      case "storage.set":
        await channel.send({ method: "storage.set", key: request.key, value: request.value });
        return null;

      case "storage.delete":
        await channel.send({ method: "storage.delete", key: request.key });
        return null;

      case "storage.keys":
        return channel.send({ method: "storage.keys" });

      case "identity.miniapp":
        return channel.send({ method: "identity.miniapp" });

      case "identity.sign": {
        const value = (await channel.send(
          { method: "identity.sign", purpose: "miniapp-data" },
          undefined,
          transferable(request.bytes),
        )) as { readonly signature?: unknown };
        if (typeof value.signature !== "string") {
          throw new Error("the shell did not return a signature");
        }
        return value.signature;
      }

      case "notifications.permission":
        return channel.send({ method: "notifications.permission" });

      case "notifications.request":
        return channel.send({ method: "notifications.request" });

      case "notifications.schedule":
        return channel.send({
          method: "notifications.schedule",
          id: request.notification.id,
          title: request.notification.title,
          at: request.notification.at,
        });

      case "notifications.cancel":
        await channel.send({ method: "notifications.cancel", id: request.id });
        return null;

      case "notifications.cancelAll":
        await channel.send({ method: "notifications.cancelAll" });
        return null;

      case "files.list": {
        const value = await channel.send({
          method: "files.list",
          ...(request.path === undefined ? {} : { path: request.path }),
        });
        return Array.isArray(value)
          ? value.map(entryOf).filter((entry): entry is FileEntry => entry !== null)
          : [];
      }

      case "files.stat": {
        const value = (await channel.send({
          method: "files.stat",
          path: request.path,
        })) as { readonly entry?: unknown };
        return entryOf(value.entry);
      }

      case "files.mkdir":
        await channel.send({ method: "files.mkdir", path: request.path });
        return null;

      case "files.read": {
        const value = (await channel.send({
          method: "files.read",
          path: request.path,
          ...(request.maxBytes === undefined ? {} : { maxBytes: request.maxBytes }),
        })) as { readonly bytes?: unknown };
        return fromBase64(typeof value.bytes === "string" ? value.bytes : "");
      }

      case "files.write": {
        const value = (await channel.send(
          {
            method: "files.write",
            path: request.path,
            ...(request.atomic === undefined ? {} : { atomic: request.atomic }),
            ...(request.expectedMtimeMs === undefined
              ? {}
              : { expectedMtimeMs: request.expectedMtimeMs }),
          },
          toBase64(request.bytes),
        )) as { readonly entry?: unknown };
        const entry = entryOf(value.entry);
        if (entry === null) throw new Error("the shell refused the write");
        return entry;
      }

      case "files.rename":
        await channel.send({ method: "files.rename", from: request.from, to: request.to });
        return null;

      case "files.remove":
        await channel.send({
          method: "files.remove",
          path: request.path,
          ...(request.recursive === undefined ? {} : { recursive: request.recursive }),
        });
        return null;

      case "files.backup": {
        const value = stringField(
          await channel.send({ method: "files.backup", path: request.path }),
          "path",
        );
        if (value === null) throw new Error("the superapp refused the backup");
        return value;
      }

      case "files.lock": {
        const value = (await channel.send({
          method: "files.lock",
          path: request.path,
        })) as MiniappTransportLock;
        return { token: value.token, path: value.path };
      }

      case "files.unlock":
        await channel.send({ method: "files.unlock", token: request.token });
        return null;

      case "files.pickOpen": {
        const value = (await channel.send({
          method: "files.pickOpen",
          filters: request.filters,
        })) as Record<string, unknown>;
        const token = stringField(value, "token");
        if (token === null) return null;
        const name = stringField(value, "name") ?? "";
        const mimeType = stringField(value, "mimeType") ?? "";
        const bytes = typeof value.bytes === "string" ? fromBase64(value.bytes) : new Uint8Array(0);
        picked.set(token, { name, mimeType, bytes });
        return {
          token,
          name,
          mimeType,
          size: bytes.byteLength,
        } satisfies MiniappTransportFileHandle;
      }

      case "files.pickSave": {
        const value = (await channel.send({
          method: "files.pickSave",
          suggestedName: request.suggestedName,
        })) as Record<string, unknown>;
        const token = stringField(value, "token");
        if (token === null) return null;
        const name = stringField(value, "name") ?? request.suggestedName;
        const mimeType = stringField(value, "mimeType") ?? "";
        saveTokens.add(token);
        return { token, name, mimeType, size: 0 } satisfies MiniappTransportFileHandle;
      }

      case "files.readHandle": {
        if (saveTokens.has(request.token)) {
          throw new Error("This file was opened for saving, so it has no contents to read.");
        }
        const handle = picked.get(request.token);
        if (handle?.bytes === undefined || handle.bytes === null) {
          throw new Error("that picked file is no longer open");
        }
        return handle.bytes;
      }

      case "files.writeHandle": {
        if (!saveTokens.has(request.token)) {
          throw new Error("This file was opened for reading, so it cannot be written.");
        }
        await channel.send(
          { method: "files.writeSave", token: request.token },
          toBase64(request.bytes),
        );
        return null;
      }

      case "files.closeHandle":
        picked.delete(request.token);
        saveTokens.delete(request.token);
        await channel.send({ method: "files.closeHandle", token: request.token });
        return null;

      case "files.importFile": {
        const value = (await channel.send({
          method: "files.importFile",
          token: request.token,
          ...(request.name === undefined ? {} : { name: request.name }),
        })) as { readonly entry?: unknown };
        const entry = entryOf(value.entry);
        if (entry === null) throw new Error("the shell refused the import");
        return entry;
      }

      case "files.importFolder": {
        const value = (await channel.send({
          method: "files.importFolder",
          ...(request.destination === undefined ? {} : { destination: request.destination }),
        })) as { readonly path?: unknown; readonly entries?: unknown };
        if (typeof value.path !== "string" || !Array.isArray(value.entries)) return null;
        return {
          path: value.path,
          entries: value.entries.map(entryOf).filter((entry): entry is FileEntry => entry !== null),
        };
      }

      case "setTitle":
        await channel.send({ method: "miniapp.setTitle", title: request.title });
        return null;

      case "openExternal":
        await channel.send({ method: "miniapp.openExternal", url: request.url });
        return null;

      default: {
        const unreachable: never = request;
        throw new Error(`unknown request ${JSON.stringify(unreachable)}`);
      }
    }
  }

  return {
    miniappId: context.miniappId,
    containerId: context.containerId,
    capabilities: context.capabilities,
    features,
    info,
    theme: context.theme,
    request: <K extends MiniappTransportRequest["method"]>(
      request: Extract<MiniappTransportRequest, { readonly method: K }>,
    ) => perform(request) as Promise<MiniappTransportReplies[K]>,
    on: <E extends MiniappTransportEvent>(
      event: E,
      listener: (payload: MiniappTransportEvents[E]) => void,
    ) => {
      const set = listeners.get(event) ?? new Set<AnyListener>();
      set.add(listener as AnyListener);
      listeners.set(event, set);
      return () => {
        set.delete(listener as AnyListener);
      };
    },
  };
}
