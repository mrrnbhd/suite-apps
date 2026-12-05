import {
  exportScreenFile,
  isScreenRow,
  MAX_SCREEN_PLACEMENTS,
  type PlacedWidget,
  parseScreenFile,
  planPlacement,
  SCREEN_UNDO_WINDOW_MS,
  type Screen,
  ScreenDocument,
  SUITE_SCREEN_FORMAT,
  SUITE_SCREEN_VERSION,
  screenPlacementCount,
  sizeCells,
} from "@suite/miniapp/screens";
import type { KeyValueStore } from "../contract/index.js";

/**
 * The superapp's Screen document, on the phone.
 *
 * A Screen is the superapp's own composition: which widgets exist, at what size, with
 * which instance settings. It is not a miniapp document and it never holds app data.
 * `@suite/miniapp/screens` owns the shape, the Loro containers and every mutation; this
 * module owns the one thing that package cannot: where the bytes live.
 *
 * The store is the shell's key-value store rather than a file, because a WebView has
 * no Node filesystem and a Screen is a few kilobytes. Each Screen is one snapshot
 * under `screen:<id>`; `index` names the Home role. A snapshot that cannot be read is
 * kept, named as unreadable, and never deleted: the person keeps the only copy.
 */

export const HOME_SCREEN_ID = "go-home";
export const HOME_SCREEN_NAME = "Home";

export const GO_SUPERAPP_APP_ID = "go";
export const GO_SUPERAPP_APP_NAME = "Suite Go";
export const GO_APPS_WIDGET = "go.apps";

const INDEX_KEY = "index";
const SCREEN_PREFIX = "screen:";
const INDEX_VERSION = 1;
const MAX_SCREEN_BYTES = 4 * 1024 * 1024;
const SCREEN_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const SCREEN_NAME_LIMIT = 120;

export interface GoScreenSummary {
  readonly id: string;
  readonly name: string;
  readonly readable: boolean;
}

/** The result of importing one `.screen` file. A refusal writes nothing. */
export type GoScreenImport =
  | {
      readonly ok: true;
      readonly id: string;
      readonly name: string;
      readonly home: boolean;
      readonly fromVersion: number;
    }
  | { readonly ok: false; readonly message: string };

export type GoScreenRemoval =
  | { readonly ok: true; readonly homeId: string }
  | {
      readonly ok: false;
      readonly reason: "missing" | "last" | "replacement";
      readonly message: string;
    };

interface ScreenRecord {
  readonly id: string;
  readonly document: ScreenDocument | null;
  readonly name: string;
  readonly readable: boolean;
  /** The last placement state and when it changed, kept for one-step Undo. */
  readonly previous?: { readonly screen: Screen; readonly at: number } | null;
}

export interface ScreenSet {
  homeId(): string;
  summaries(): readonly GoScreenSummary[];
  /** One Screen, or null when it is not in the set or could not be read. */
  screen(id: string): Screen | null;
  /** The order keys of one Screen, aligned with its widgets. */
  keys(id: string): readonly string[];
  create(name: string): Promise<string>;
  rename(id: string, name: string): Promise<boolean>;
  duplicate(id: string): Promise<string | null>;
  remove(id: string, replacementId: string | null): Promise<GoScreenRemoval>;
  setHome(id: string): Promise<boolean>;
  add(id: string, registryId: string, size: Screen["widgets"][number]["size"]): Promise<boolean>;
  removeWidget(id: string, registryId: string): Promise<boolean>;
  moveWidget(id: string, registryId: string, direction: "earlier" | "later"): Promise<boolean>;
  resizeWidget(id: string, registryId: string, size: string): Promise<boolean>;
  placeWidget(id: string, registryId: string, x: number, y: number): Promise<boolean>;
  reorder(id: string, registryId: string, beforeRegistryId: string | null): Promise<boolean>;
  undo(id: string): Promise<boolean>;
  exportScreen(id: string): Uint8Array | null;
  importScreen(bytes: Uint8Array): Promise<GoScreenImport>;
  flush(): Promise<void>;
}

/** A lower kebab-case id from a name, made unique against the ids already in the set. */
export function screenIdFor(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 48) || "screen";
  const start = /^[a-z0-9]/u.test(base) ? base : `s-${base}`;
  if (!taken.has(start)) return start;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${start}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Trim and bound a name a person typed. A blank name is not a name. */
export function screenName(value: string): string {
  const trimmed = value.trim().replace(/\s+/gu, " ").slice(0, SCREEN_NAME_LIMIT);
  return trimmed.length > 0 ? trimmed : "Untitled Screen";
}

export function isScreenId(value: string): boolean {
  return SCREEN_ID_PATTERN.test(value);
}

/** The Screen a fresh device starts with: Home holding the superapp's own app library. */
export function defaultHomeScreen(): Screen {
  return {
    format: SUITE_SCREEN_FORMAT,
    version: SUITE_SCREEN_VERSION,
    id: HOME_SCREEN_ID,
    name: HOME_SCREEN_NAME,
    widgets: [{ registryId: GO_APPS_WIDGET, size: "full", x: 0, y: 0 }],
  };
}

function flatWidgets(screen: Screen, keys: readonly string[]): readonly PlacedWidget[] {
  let rowNumber = 0;
  return screen.widgets.map((entry, index) => {
    let fallback: string;
    if (isScreenRow(entry)) {
      rowNumber += 1;
      fallback = `#row-${rowNumber}`;
    } else {
      fallback = entry.registryId;
    }
    return {
      registryId: keys[index] ?? fallback,
      x: entry.x,
      y: entry.y,
      size: entry.size,
    };
  });
}

function documentFor(screen: Screen): ScreenDocument {
  const created = ScreenDocument.fromJson(screen);
  if (!created.ok) throw new Error(created.message);
  return created.document;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array | null {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
}

interface StoredIndex {
  readonly version: number;
  readonly homeId: string;
}

function parseIndex(raw: string | null): string | null {
  if (raw === null || raw.length === 0) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (record.version !== INDEX_VERSION) return null;
    if (typeof record.homeId !== "string" || !isScreenId(record.homeId)) return null;
    return record.homeId;
  } catch {
    return null;
  }
}

export async function openScreenSet(store: KeyValueStore): Promise<ScreenSet> {
  const records = new Map<string, ScreenRecord>();
  let homeId = HOME_SCREEN_ID;

  const keys = await store.keys();
  for (const key of keys) {
    if (!key.startsWith(SCREEN_PREFIX)) continue;
    const id = key.slice(SCREEN_PREFIX.length);
    if (!isScreenId(id)) continue;
    const raw = await store.get(key);
    const bytes = raw === null || raw.length > MAX_SCREEN_BYTES * 2 ? null : decodeBase64(raw);
    const opened = bytes === null ? null : ScreenDocument.open(bytes);
    if (opened === null || !opened.ok) {
      records.set(id, { id, document: null, name: id, readable: false });
      continue;
    }
    const screen = opened.document.state();
    records.set(id, { id, document: opened.document, name: screen.name, readable: true });
  }

  const indexHome = parseIndex(await store.get(INDEX_KEY));
  if (indexHome !== null && records.get(indexHome)?.readable === true) homeId = indexHome;
  else if (records.get(HOME_SCREEN_ID)?.readable === true) homeId = HOME_SCREEN_ID;
  else {
    const first = [...records.values()].find((record) => record.readable);
    if (first !== undefined) homeId = first.id;
  }

  // Home is always a Screen the chrome can open, even on a fresh store where the
  // default composition has not been written yet. It is written on the first edit.
  const homeRecord = records.get(homeId);
  if (homeRecord === undefined) {
    const document = documentFor(defaultHomeScreen());
    records.set(homeId, {
      id: homeId,
      document,
      name: document.state().name,
      readable: true,
    });
  } else if (homeRecord.readable !== true || homeRecord.document === null) {
    // A Home whose snapshot cannot be read is kept beside a fresh one rather than
    // overwritten: the person's file is the only copy, and the superapp still needs a
    // surface to open. The unreadable record stays visible in the Screens manager.
    homeId = screenIdFor(HOME_SCREEN_NAME, new Set(records.keys()));
    const document = documentFor({ ...defaultHomeScreen(), id: homeId });
    records.set(homeId, {
      id: homeId,
      document,
      name: HOME_SCREEN_NAME,
      readable: true,
    });
  }

  let writeChain: Promise<void> = Promise.resolve();

  const persist = (id: string, document: ScreenDocument): Promise<void> => {
    const snapshot = encodeBase64(document.export());
    const next = writeChain.then(() => store.set(`${SCREEN_PREFIX}${id}`, snapshot));
    writeChain = next.catch(() => undefined);
    return next;
  };

  const persistIndex = async (): Promise<void> => {
    const index: StoredIndex = { version: INDEX_VERSION, homeId };
    await store.set(INDEX_KEY, JSON.stringify(index));
  };

  const summaries = (): readonly GoScreenSummary[] =>
    [...records.values()]
      .map((record) => ({ id: record.id, name: record.name, readable: record.readable }))
      .sort((left, right) => {
        if (left.id === homeId) return -1;
        if (right.id === homeId) return 1;
        return left.name.localeCompare(right.name);
      });

  const recordOf = (id: string): ScreenRecord | undefined => records.get(id);

  const mutate = async (
    id: string,
    change: (document: ScreenDocument) => boolean,
  ): Promise<boolean> => {
    const record = recordOf(id);
    if (record === undefined || record.document === null) return false;
    const before = record.document.state();
    if (!change(record.document)) return false;
    records.set(id, {
      ...record,
      name: record.document.state().name,
      previous: { screen: before, at: Date.now() },
    });
    await persist(id, record.document);
    return true;
  };

  const setHome = async (id: string): Promise<boolean> => {
    const record = recordOf(id);
    if (record === undefined || record.document === null) return false;
    homeId = id;
    await persistIndex();
    return true;
  };

  return {
    homeId: () => homeId,
    summaries,
    screen(id) {
      const record = recordOf(id);
      return record?.document?.state() ?? null;
    },

    keys(id) {
      const record = recordOf(id);
      return record?.document?.keys() ?? [];
    },

    async create(name) {
      const label = screenName(name);
      const id = screenIdFor(label, new Set(records.keys()));
      const screen: Screen = {
        format: SUITE_SCREEN_FORMAT,
        version: SUITE_SCREEN_VERSION,
        id,
        name: label,
        widgets: [],
      };
      const document = documentFor(screen);
      records.set(id, { id, document, name: label, readable: true });
      await persist(id, document);
      return id;
    },

    async rename(id, name) {
      const record = recordOf(id);
      if (record?.document === undefined || record.document === null) return false;
      const label = screenName(name);
      const screen = record.document.state();
      const renamed = documentFor({ ...screen, name: label });
      records.set(id, { id, document: renamed, name: label, readable: true });
      await persist(id, renamed);
      return true;
    },

    async duplicate(id) {
      const record = recordOf(id);
      if (record?.document === undefined || record.document === null) return null;
      const source = record.document.state();
      const label = screenName(`${source.name} copy`);
      const copy: Screen = {
        ...source,
        id: screenIdFor(label, new Set(records.keys())),
        name: label,
        widgets: source.widgets.map((entry) =>
          isScreenRow(entry)
            ? {
                ...entry,
                items: entry.items.map((item) => ({
                  ...item,
                  ...(item.settings === undefined ? {} : { settings: { ...item.settings } }),
                })),
              }
            : {
                ...entry,
                ...(entry.settings === undefined ? {} : { settings: { ...entry.settings } }),
              },
        ),
      };
      const document = documentFor(copy);
      records.set(copy.id, { id: copy.id, document, name: label, readable: true });
      await persist(copy.id, document);
      return copy.id;
    },

    async remove(id, replacementId) {
      if (!records.has(id)) {
        return { ok: false, reason: "missing", message: "That Screen is no longer here." };
      }
      const all = summaries();
      if (all.length <= 1) {
        return {
          ok: false,
          reason: "last",
          message: `The superapp kept ${all[0]?.name ?? id}. A Screens set needs at least one Screen.`,
        };
      }
      if (id === homeId) {
        const replacement = all.find((screen) => screen.id === replacementId && screen.id !== id);
        if (replacement === undefined) {
          return {
            ok: false,
            reason: "replacement",
            message:
              "Home can only be deleted once another Screen becomes Home. Choose a replacement first.",
          };
        }
        await setHome(replacement.id);
      }
      records.delete(id);
      await store.delete(`${SCREEN_PREFIX}${id}`);
      return { ok: true, homeId };
    },

    setHome,

    add(id, registryId, size) {
      return mutate(id, (document) =>
        screenPlacementCount(document.state().widgets) >= MAX_SCREEN_PLACEMENTS
          ? false
          : document.add({ registryId, size }),
      );
    },

    removeWidget(id, registryId) {
      return mutate(id, (document) => document.remove(registryId));
    },

    moveWidget(id, registryId, direction) {
      return mutate(id, (document) => document.moveBy(registryId, direction));
    },

    resizeWidget(id, registryId, size) {
      if (!isWidgetSize(size)) return Promise.resolve(false);
      return mutate(id, (document) => {
        const state = document.state();
        const current = flatWidgets(state, document.keys()).find(
          (entry) => entry.registryId === registryId,
        );
        if (current === undefined) return false;
        const cells = sizeCells(size);
        const x = Math.min(current.x, 4 - cells.w);
        const plan = planPlacement(flatWidgets(state, document.keys()), {
          registryId,
          x,
          y: current.y,
          size,
        });
        if (!plan.ok) return false;
        for (const move of plan.moves) document.place(move.registryId, move.x, move.y);
        return document.resize(registryId, size);
      });
    },

    placeWidget(id, registryId, x, y) {
      return mutate(id, (document) => {
        const state = document.state();
        const current = flatWidgets(state, document.keys()).find(
          (entry) => entry.registryId === registryId,
        );
        if (current === undefined) return false;
        const plan = planPlacement(flatWidgets(state, document.keys()), {
          registryId,
          x,
          y,
          size: current.size,
        });
        if (!plan.ok) return false;
        for (const move of plan.moves) document.place(move.registryId, move.x, move.y);
        return document.place(registryId, x, y);
      });
    },

    reorder(id, registryId, beforeRegistryId) {
      return mutate(id, (document) => {
        const state = document.state();
        const flat = flatWidgets(state, document.keys());
        if (!flat.some((entry) => entry.registryId === registryId)) return false;
        if (beforeRegistryId === null) {
          const last = [...flat].reverse().find((entry) => entry.registryId !== registryId);
          return last === undefined ? false : document.move(registryId, { after: last.registryId });
        }
        if (!flat.some((entry) => entry.registryId === beforeRegistryId)) return false;
        return document.move(registryId, { before: beforeRegistryId });
      });
    },

    async undo(id) {
      const record = recordOf(id);
      if (record?.document === undefined || record.document === null || record.previous == null) {
        return false;
      }
      if (Date.now() - record.previous.at > SCREEN_UNDO_WINDOW_MS) {
        records.set(id, { ...record, previous: null });
        return false;
      }
      const document = documentFor(record.previous.screen);
      records.set(id, {
        ...record,
        document,
        name: document.state().name,
        previous: null,
      });
      await persist(id, document);
      return true;
    },

    exportScreen(id) {
      const record = recordOf(id);
      if (record?.document === undefined || record.document === null) return null;
      return exportScreenFile(record.document, { home: id === homeId });
    },

    async importScreen(bytes) {
      const parsed = parseScreenFile(bytes);
      if (!parsed.ok) return { ok: false, message: parsed.message };

      const taken = new Set(records.keys());
      const id = taken.has(parsed.screen.id)
        ? screenIdFor(parsed.screen.name, taken)
        : parsed.screen.id;
      const screen: Screen = { ...parsed.screen, id };
      const document = documentFor(screen);
      records.set(id, { id, document, name: screen.name, readable: true });
      await persist(id, document);
      if (parsed.home) await setHome(id);
      return {
        ok: true,
        id,
        name: screen.name,
        home: homeId === id,
        fromVersion: parsed.fromVersion,
      };
    },

    async flush() {
      await writeChain;
      for (const record of records.values()) {
        if (record.document !== null && record.readable) await persist(record.id, record.document);
      }
    },
  };
}

/** True when the string is one of the contract's three size classes. */
function isWidgetSize(value: string): value is Screen["widgets"][number]["size"] {
  return (
    value === "1x1" || value === "2x1" || value === "1x2" || value === "2x2" || value === "full"
  );
}
