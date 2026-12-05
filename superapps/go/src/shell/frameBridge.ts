import type { MiniappLaunchContext, RecentDocument } from "@suite/miniapp-runtime";
import { FileStoreError } from "@suite/superapp-runtime/superapp/files/core";
import type {
  DocumentSummary,
  FileEntry,
  FileService,
  FrameAnswer,
  FrameRequest,
  FrameTheme,
  MiniappCapability,
  MiniappManifest,
  ModuleSuperapp,
  PickedFile,
} from "../contract/index.js";
import {
  FRAME_PROTOCOL,
  isFrameEnvelope,
  isWithinFrameBytes,
  MAX_FRAME_BYTES,
  type MiniappRecordPurpose,
} from "../contract/index.js";
import { CAPABILITY_DENIALS } from "../superapp/consent.js";
import { mimeFor } from "../superapp/files.js";

/**
 * The shell's half of the frame bridge.
 *
 * One listener, one switch on `request.method`, one reply per envelope. Every branch answers
 * with the same `ModuleSuperapp` call the shell's in-document modules use, so a domain gets the same
 * behaviour in either mode — and a method the shell has not implemented answers an honest
 * failure rather than `undefined`.
 *
 * The file branches do not call `superapp.files`. They use the `files` service the frame was opened
 * with, which is built from the frame's own manifest: the sender is the frame, and its identity
 * is the miniapp the shell mounted. No request on this wire carries a root.
 */

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  // A file can be far larger than a document title. Spreading the whole buffer
  // into one `String.fromCharCode` call overflows the argument limit.
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/**
 * Which capability each request needs.
 *
 * `ready` and `theme` are absent on purpose: a miniapp that cannot ask what it is or how it should
 * look cannot render, and neither answer reveals anything (ADR-0001).
 */
const REQUIRED_CAPABILITY: Readonly<Record<FrameRequest["method"], MiniappCapability | null>> = {
  ready: null,
  theme: null,
  launch: null,
  "miniapp.setTitle": null,
  "miniapp.openExternal": "network",
  "documents.list": "documents",
  "documents.create": "documents",
  "documents.open": "documents",
  "documents.save": "documents",
  "documents.remove": "documents",
  "identity.miniapp": "identity.miniapp",
  "identity.sign": "identity.miniapp",
  "storage.get": "storage",
  "storage.set": "storage",
  "storage.delete": "storage",
  "storage.keys": "storage",
  "recents.list": "recents",
  "recents.remember": "recents",
  "recents.forget": "recents",
  "notifications.permission": "notifications",
  "notifications.request": "notifications",
  "notifications.schedule": "notifications",
  "notifications.cancel": "notifications",
  "notifications.cancelAll": "notifications",
  "files.list": "files",
  "files.stat": "files",
  "files.mkdir": "files",
  "files.read": "files",
  "files.write": "files",
  "files.rename": "files",
  "files.remove": "files",
  "files.backup": "files",
  "files.lock": "files",
  "files.unlock": "files",
  "files.pickOpen": "files",
  "files.pickSave": "files",
  "files.writeSave": "files",
  "files.importFile": "files",
  "files.importFolder": "files",
  "files.closeHandle": "files",
  "files.exportFile": "files",
  "files.share": "files",
};

/**
 * A capability the manifest declares, required or optional.
 *
 * `optionalCapabilities` means "use it when the superapp has it". The miniapp-facing
 * superapp already treats both lists as the miniapp's declaration, so the enforcement
 * point must agree: a request for a declared optional capability is answered,
 * and only a capability named in neither list is refused.
 */
function declaresCapability(manifest: MiniappManifest, capability: MiniappCapability): boolean {
  return (
    manifest.capabilities.includes(capability) ||
    manifest.optionalCapabilities?.includes(capability) === true
  );
}

export interface FrameBridgeOptions {
  readonly superapp: ModuleSuperapp;
  /** The installed miniapp, for its declared capabilities and its name in a refusal. */
  readonly manifest: () => MiniappManifest | null;
  /**
   * The store the sender may use.
   *
   * Built once for the mounted miniapp, from the manifest. The bridge never derives it from a
   * request: a miniapp naming another miniapp's id in a message is still answered by this store.
   */
  readonly files: FileService;
  readonly theme: () => FrameTheme;
  /**
   * Ask the person at the tier the capability names (S4.2).
   *
   * The bridge is the enforcement point because it is where data would actually
   * move. Omitting the gate is a shell with no consent record; production always
   * supplies one.
   */
  readonly consent?: (capability: MiniappCapability) => Promise<boolean>;
  /** The context this frame was opened with. `launcher` when the shell made no choice. */
  readonly launch?: () => MiniappLaunchContext;
  /**
   * This miniapp's rows of the shell's recent list.
   *
   * Metadata only: another miniapp's row carries no document id (S11.1), so the
   * shell filters before answering and the bridge never sees one.
   */
  readonly recents?: () => Promise<readonly RecentDocument[]>;
  /** Rename this frame's tab. Absent when the shell has no header to rename. */
  readonly setTitle?: (title: string) => void;
  /** Open an http(s) link outside the miniapp. Gated by the `network` capability above. */
  readonly openExternal?: (url: string) => Promise<void>;
  /** Where replies go. The iframe's `contentWindow`. */
  readonly target: () => Window | null;
}

export interface FrameServer {
  /** Answer one request. Split from the transport so a test can drive the bridge directly. */
  answer(request: FrameRequest, payload?: string, bytes?: Uint8Array): Promise<FrameAnswer>;
  /** Release every lock this frame took. Called when the frame is destroyed. */
  dispose(): void;
}

/** The request handler, without the `postMessage` transport. */
export function createFrameServer(options: FrameBridgeOptions): FrameServer {
  /** Token to lock. A miniapp never sees the lock object, only the outcome. */
  const locks = new Map<string, Awaited<ReturnType<FileService["lock"]>>>();
  /**
   * Picked files, by the token this frame issued.
   *
   * The bytes are here because the person chose the file; the miniapp may read the
   * copy it was given and may spend the token once to import it into its own
   * root. A token from another frame names nothing in this map.
   */
  const pickedFiles = new Map<string, PickedFile>();
  /** A destination token, and the name the person will see. */
  const saveTargets = new Map<string, { readonly name: string; readonly mimeType: string }>();
  const files = options.files;

  const answer = async (
    request: FrameRequest,
    payload: string | undefined,
    bytes: Uint8Array | undefined,
  ): Promise<FrameAnswer> => {
    const { superapp } = options;

    // The bound is checked before a branch can allocate from the message. A
    // document now arrives as bytes, so an unbounded one would be an unbounded
    // copy in the shell as well as in the frame.
    if (bytes !== undefined && !isWithinFrameBytes(bytes)) {
      return {
        ok: false,
        message: `that payload is ${bytes.byteLength} bytes; the frame bridge carries at most ${MAX_FRAME_BYTES}`,
      };
    }

    // Deny by default, checked per request rather than at install: the request is where the data
    // would actually move, and a check at install protects nobody.
    const manifest = options.manifest();
    const required = REQUIRED_CAPABILITY[request.method];
    if (required !== null) {
      if (manifest === null) {
        return { ok: false, message: "this frame has no installed miniapp identity" };
      }
      if (!declaresCapability(manifest, required)) {
        return {
          ok: false,
          message: `${manifest.name} ${manifest.version} asked for "${required}" but does not declare it.`,
        };
      }
      // S4.2: a declared capability is not consent. The record answers at its
      // tier, and a remembered denial is returned without asking again.
      if (options.consent !== undefined && !(await options.consent(required))) {
        return {
          ok: false,
          message:
            CAPABILITY_DENIALS[required] ??
            `${required} is off for ${manifest.name}; ask again in Settings → Apps.`,
        };
      }
    }

    try {
      switch (request.method) {
        case "ready":
          return { ok: true, value: { moduleId: superapp.moduleId } };

        case "theme":
          return { ok: true, value: options.theme() };

        case "launch":
          return { ok: true, value: options.launch?.() ?? { kind: "launcher" } };

        case "miniapp.setTitle": {
          if (options.setTitle === undefined) {
            return { ok: false, message: "this superapp has no tab title to rename" };
          }
          options.setTitle(request.title);
          return { ok: true, value: null };
        }

        case "miniapp.openExternal": {
          if (options.openExternal === undefined) {
            return { ok: false, message: "this superapp cannot open a link outside the miniapp" };
          }
          await options.openExternal(request.url);
          return { ok: true, value: null };
        }

        case "documents.list": {
          // The request may narrow to one module. A miniapp cannot invent another domain's id into
          // anything dangerous — it still only receives summaries — but honouring the argument is
          // what makes "list my documents" mean that, instead of "list everything".
          const list: readonly DocumentSummary[] = await superapp.documents.list(request.moduleId);
          return { ok: true, value: list };
        }

        case "documents.create": {
          const created = await superapp.documents.create({
            moduleId: superapp.moduleId,
            name: request.name,
          });
          // Bytes stay bytes. Structured clone carries a Uint8Array directly,
          // so there is no string form of a document here to inspect (#149).
          return { ok: true, value: { ...created, bytes: created.bytes } };
        }

        case "documents.open": {
          const opened = await superapp.documents.open(request.id);
          if (!opened) return { ok: true, value: null };
          return { ok: true, value: { ...opened, bytes: opened.bytes } };
        }

        case "documents.save": {
          // A miniapp built before #149 still sends base64 in `payload`. Refuse it
          // with a sentence rather than decoding a string as if it were bytes.
          if (payload !== undefined && bytes === undefined) {
            return {
              ok: false,
              message:
                "documents.save no longer accepts base64; send the document as Uint8Array bytes (#149)",
            };
          }
          if (bytes === undefined) {
            return { ok: false, message: "documents.save needs document bytes" };
          }
          const saved = await superapp.documents.save(request.id, {
            bytes,
            ...(request.title === undefined ? {} : { title: request.title }),
          });
          return { ok: true, value: saved };
        }

        case "documents.remove":
          await superapp.documents.remove(request.id);
          return { ok: true, value: null };

        case "identity.miniapp":
          return { ok: true, value: await superapp.identity.miniapp() };

        case "identity.sign": {
          if (bytes === undefined) {
            return { ok: false, message: "identity.sign needs bytes" };
          }
          const signature = await superapp.identity.sign(
            request.purpose as MiniappRecordPurpose,
            bytes,
          );
          return { ok: true, value: { signature } };
        }

        case "storage.get":
          return { ok: true, value: await superapp.storage.get(request.key) };

        case "storage.set":
          await superapp.storage.set(request.key, request.value);
          return { ok: true, value: null };

        case "storage.delete":
          await superapp.storage.delete(request.key);
          return { ok: true, value: null };

        case "storage.keys":
          return { ok: true, value: await superapp.storage.keys() };

        case "recents.list": {
          if (options.recents === undefined) {
            return { ok: false, message: "this superapp keeps no recent list" };
          }
          return { ok: true, value: await options.recents() };
        }

        case "recents.remember":
          superapp.recents.remember(request.documentId, request.title);
          return { ok: true, value: null };

        case "recents.forget":
          superapp.recents.forget(request.documentId);
          return { ok: true, value: null };

        case "notifications.permission":
          return { ok: true, value: await superapp.notifications.permission() };

        case "notifications.request":
          return { ok: true, value: await superapp.notifications.request() };

        case "notifications.schedule":
          return {
            ok: true,
            value: await superapp.notifications.schedule({
              id: request.id,
              title: request.title,
              at: request.at,
            }),
          };

        case "notifications.cancel":
          await superapp.notifications.cancel(request.id);
          return { ok: true, value: null };

        case "notifications.cancelAll":
          await superapp.notifications.cancelAll();
          return { ok: true, value: null };

        case "files.list":
          return {
            ok: true,
            value: await files.list(request.path ?? ""),
          };

        case "files.stat":
          return { ok: true, value: { entry: await files.stat(request.path) } };

        case "files.mkdir":
          await files.mkdir(request.path);
          return { ok: true, value: null };

        case "files.read": {
          const bytes = await files.read(
            request.path,
            request.maxBytes === undefined ? {} : { maxBytes: request.maxBytes },
          );
          return { ok: true, value: { bytes: toBase64(bytes) } };
        }

        case "files.write": {
          if (payload === undefined) {
            return { ok: false, message: "files.write needs a payload" };
          }
          const entry = await files.write(request.path, fromBase64(payload), {
            ...(request.atomic === undefined ? {} : { atomic: request.atomic }),
            ...(request.expectedMtimeMs === undefined
              ? {}
              : { expectedMtimeMs: request.expectedMtimeMs }),
          });
          return { ok: true, value: { entry } };
        }

        case "files.rename":
          await files.rename(request.from, request.to);
          return { ok: true, value: null };

        case "files.remove":
          await files.remove(
            request.path,
            request.recursive === undefined ? {} : { recursive: request.recursive },
          );
          return { ok: true, value: null };

        case "files.backup":
          return { ok: true, value: { path: await files.backup(request.path) } };

        case "files.lock": {
          const lock = await files.lock(request.path);
          const token = crypto.randomUUID();
          locks.set(token, lock);
          return { ok: true, value: { token, path: lock.path } };
        }

        case "files.unlock": {
          const lock = locks.get(request.token);
          // An unknown token is ignored rather than reported: a guessed token must
          // not become a way to learn whether another frame holds a lock.
          if (lock === undefined) return { ok: true, value: null };
          locks.delete(request.token);
          await lock.release();
          return { ok: true, value: null };
        }

        case "files.pickOpen": {
          const picked = await files.pickOpen(request.filters);
          if (picked === null) return { ok: true, value: {} };
          const token = crypto.randomUUID();
          pickedFiles.set(token, picked);
          return {
            ok: true,
            value: {
              token,
              name: picked.name,
              mimeType: picked.mimeType,
              bytes: toBase64(picked.bytes),
            },
          };
        }

        case "files.pickSave": {
          const token = crypto.randomUUID();
          const name = request.suggestedName;
          saveTargets.set(token, { name, mimeType: mimeFor(name) });
          return { ok: true, value: { token, name, mimeType: mimeFor(name) } };
        }

        case "files.writeSave": {
          const target = saveTargets.get(request.token);
          if (target === undefined) {
            return { ok: false, message: "that save destination is no longer open" };
          }
          if (payload === undefined) {
            return { ok: false, message: "files.writeSave needs a payload" };
          }
          return {
            ok: true,
            value: await files.exportFile({
              name: target.name,
              mimeType: target.mimeType,
              bytes: fromBase64(payload),
            }),
          };
        }

        case "files.importFile": {
          const picked = pickedFiles.get(request.token);
          if (picked === undefined) {
            return { ok: false, message: "that picked file is no longer open" };
          }
          const entry = await files.write(request.name ?? picked.name, picked.bytes);
          return { ok: true, value: { entry } };
        }

        case "files.importFolder": {
          if (files.pickFolder === undefined) {
            return { ok: false, message: "this superapp cannot import a folder" };
          }
          const picked = await files.pickFolder();
          if (picked === null) return { ok: true, value: {} };
          const destination = request.destination ?? picked.name;
          const entries: FileEntry[] = [];
          for (const file of picked.files) {
            entries.push(await files.write(`${destination}/${file.path}`, file.bytes));
          }
          return { ok: true, value: { path: destination, entries } };
        }

        case "files.closeHandle":
          pickedFiles.delete(request.token);
          saveTargets.delete(request.token);
          return { ok: true, value: null };

        case "files.exportFile": {
          if (payload === undefined) {
            return { ok: false, message: "files.exportFile needs a payload" };
          }
          return {
            ok: true,
            value: await files.exportFile({
              name: request.name,
              mimeType: request.mimeType,
              bytes: fromBase64(payload),
            }),
          };
        }

        case "files.share": {
          if (payload === undefined) {
            return { ok: false, message: "files.share needs a payload" };
          }
          return {
            ok: true,
            value: await files.share({
              name: request.name,
              mimeType: request.mimeType,
              bytes: fromBase64(payload),
            }),
          };
        }

        default: {
          // A miniapp built against a newer protocol asks something this shell does not know.
          // Saying so beats answering `undefined` and letting the domain fail later.
          const unreachable: never = request;
          return { ok: false, message: `unknown method ${JSON.stringify(unreachable)}` };
        }
      }
    } catch (error) {
      // A file refusal carries the code a miniapp can branch on, with the generic
      // sentence the store wrote. No absolute path or superapp detail is included.
      if (error instanceof FileStoreError) {
        return { ok: false, message: `${error.message} (${error.code})` };
      }
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  };

  return {
    answer: (request, payload, bytes) => answer(request, payload, bytes),
    dispose() {
      for (const [, lock] of locks) void lock.release().catch(() => undefined);
      locks.clear();
      pickedFiles.clear();
      saveTargets.clear();
    },
  };
}

export function serveFrame(options: FrameBridgeOptions): () => void {
  const server = createFrameServer(options);
  const handle = async (event: MessageEvent): Promise<void> => {
    if (!isFrameEnvelope(event.data)) return;
    const window = options.target();
    // A page receives messages from anything that holds a reference to it. Only
    // the frame this bridge was opened for may be answered, so another frame
    // cannot borrow this miniapp's store by posting here.
    if (window === null || event.source !== window) return;
    const envelope = event.data;
    const reply = await server.answer(envelope.request, envelope.payload, envelope.bytes);
    window.postMessage({ ...reply, protocol: FRAME_PROTOCOL, id: envelope.id }, "*");
  };

  const listener = (event: MessageEvent) => {
    // Answers are asynchronous on purpose: a domain that awaits a save should not block its
    // own render, and the shell may be reading IndexedDB.
    void handle(event);
  };

  globalThis.addEventListener("message", listener);
  return () => {
    globalThis.removeEventListener("message", listener);
    server.dispose();
  };
}
