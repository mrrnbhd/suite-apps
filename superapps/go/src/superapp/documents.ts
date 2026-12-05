import type {
  CreateDocumentInput,
  DocumentRecord,
  DocumentStore,
  DocumentSummary,
  SaveDocumentInput,
} from "../contract/index.js";

/**
 * Opaque document storage, in IndexedDB.
 *
 * The container stores bytes and a name and never looks inside, which is why this
 * file has no import from any domain. On a phone there is no user-visible folder to
 * write into yet — the app sandbox is the location — so IndexedDB stands in for the
 * file the desktop apps own. When export and Android's document picker arrive, this
 * is the only file that changes; `DocumentStore` is the seam.
 */

const DB_NAME = "suite-go";
const DB_VERSION = 1;
const STORE = "documents";

interface StoredDocument {
  readonly id: string;
  readonly moduleId: string;
  readonly name: string;
  readonly title: string;
  readonly bytes: Uint8Array;
  readonly savedAt: number;
}

/** One document as a backup reads and writes it. Bytes are the miniapp's opaque payload. */
export interface BackupDocumentRecord {
  readonly id: string;
  readonly moduleId: string;
  readonly name: string;
  readonly title: string;
  readonly bytes: Uint8Array;
  readonly savedAt: number;
}

/** The document half of a superapp backup. */
export interface DocumentBackupStore {
  list(): Promise<readonly BackupDocumentRecord[]>;
  replace(records: readonly BackupDocumentRecord[]): Promise<void>;
}

function requestOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb request failed"));
  });
}

async function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = () => {
    const database = request.result;
    if (!database.objectStoreNames.contains(STORE)) {
      const store = database.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("moduleId", "moduleId");
      store.createIndex("savedAt", "savedAt");
    }
  };
  return requestOf(request);
}

function summaryOf(document: StoredDocument): DocumentSummary {
  const { bytes: _bytes, ...summary } = document;
  return summary;
}

export function createDocumentStore(): DocumentStore {
  let database: Promise<IDBDatabase> | null = null;

  const db = () => {
    database ??= openDatabase();
    return database;
  };

  const read = async (id: string): Promise<StoredDocument | null> => {
    const handle = await db();
    const transaction = handle.transaction(STORE, "readonly");
    const result = await requestOf<StoredDocument | undefined>(
      transaction.objectStore(STORE).get(id),
    );
    return result ?? null;
  };

  const write = async (document: StoredDocument): Promise<void> => {
    const handle = await db();
    const transaction = handle.transaction(STORE, "readwrite");
    await requestOf(transaction.objectStore(STORE).put(document));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("transaction failed"));
    });
  };

  return {
    async list(moduleId) {
      const handle = await db();
      const transaction = handle.transaction(STORE, "readonly");
      const all = await requestOf<StoredDocument[]>(transaction.objectStore(STORE).getAll());
      return all
        .filter((document) => (moduleId ? document.moduleId === moduleId : true))
        .sort((left, right) => right.savedAt - left.savedAt)
        .map(summaryOf);
    },

    async create(input: CreateDocumentInput): Promise<DocumentRecord> {
      const document: StoredDocument = {
        id: crypto.randomUUID(),
        moduleId: input.moduleId,
        name: input.name,
        title: "Untitled",
        bytes: new Uint8Array(0),
        savedAt: Date.now(),
      };
      await write(document);
      return { ...summaryOf(document), bytes: document.bytes };
    },

    async open(id: string): Promise<DocumentRecord | null> {
      const found = await read(id);
      if (!found) return null;
      // A copy, so a module mutating its buffer cannot rewrite what is on disk.
      return { ...summaryOf(found), bytes: new Uint8Array(found.bytes) };
    },

    async save(id: string, input: SaveDocumentInput): Promise<DocumentSummary> {
      const found = await read(id);
      if (!found) throw new Error(`no document ${id}`);
      const next: StoredDocument = {
        ...found,
        title: input.title ?? found.title,
        bytes: input.bytes,
        savedAt: Date.now(),
      };
      await write(next);
      return summaryOf(next);
    },

    async remove(id: string): Promise<void> {
      const handle = await db();
      const transaction = handle.transaction(STORE, "readwrite");
      await requestOf(transaction.objectStore(STORE).delete(id));
    },
  };
}

/**
 * How long the first-run upgrade probe waits for IndexedDB to answer.
 *
 * A blocked open must not leave the shell on its opening splash. The probe needs
 * one bit about the profile, so three seconds is generous for a count and short
 * enough that a wedged store becomes a Retry instead of an endless wait.
 */
export const DOCUMENT_PROBE_TIMEOUT_MS = 3_000;

/** How many documents exist, without materialising a single payload byte. */
async function countDocuments(): Promise<number> {
  const handle = await openDatabase();
  try {
    const transaction = handle.transaction(STORE, "readonly");
    return await requestOf<number>(transaction.objectStore(STORE).count());
  } finally {
    // A probe connection never needs to outlive its count; close waits for the
    // read transaction to finish, and a later version bump is not blocked by it.
    handle.close();
  }
}

/**
 * Whether this profile holds any document, bounded by `timeoutMs`.
 *
 * The first-run upgrade check asks only whether a saved document proves the phone
 * was set up before the wizard existed. It counts rows rather than reading them:
 * `count()` never loads a payload, so a large store costs no more than an empty
 * one. A store that never answers rejects at the bound, which the shell renders as
 * a retryable screen rather than a permanent "Opening Suite…".
 */
export async function documentsPresent(
  options: {
    readonly timeoutMs?: number;
    /** Test seam: what "has this profile any rows" reads. */
    readonly count?: () => Promise<number>;
  } = {},
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? DOCUMENT_PROBE_TIMEOUT_MS;
  const count = options.count ?? countDocuments;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const total = await Promise.race([
      count(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`The document store did not answer within ${timeoutMs} ms.`)),
          timeoutMs,
        );
      }),
    ]);
    return total > 0;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * The backup view of the same document store.
 *
 * A backup copies every record exactly as stored — id, miniapp id, name, title,
 * saved time and the opaque bytes — and a restore replaces the store with the
 * records it verified. The container never parses a payload; it carries bytes.
 */
export function createDocumentBackup(): DocumentBackupStore {
  return {
    async list() {
      const handle = await openDatabase();
      const transaction = handle.transaction(STORE, "readonly");
      const all = await requestOf<BackupDocumentRecord[]>(transaction.objectStore(STORE).getAll());
      return all.map((record) => ({
        id: record.id,
        moduleId: record.moduleId,
        name: record.name,
        title: record.title,
        bytes: new Uint8Array(record.bytes),
        savedAt: record.savedAt,
      }));
    },

    async replace(records) {
      const handle = await openDatabase();
      const transaction = handle.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      await requestOf(store.clear());
      for (const record of records) {
        await requestOf(store.put(record));
      }
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error("transaction failed"));
      });
    },
  };
}
