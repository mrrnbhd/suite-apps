import type { MiniappStatus } from "./MiniappCard.js";
import type { CatalogueMiniappRow, MiniappRow } from "./types.js";

/**
 * One app, merged from the installed list and the catalogue list.
 *
 * Home, the catalogue and Settings → Miniapps all read this shape. The installed row wins
 * because it is the app a person already has; a catalogue entry for the same id fills in
 * the description, the archive size and a refusal without drawing a second card.
 */
export interface MiniappAppView {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly version: string;
  readonly status: MiniappStatus;
  readonly installed: MiniappRow | null;
  readonly catalogue: CatalogueMiniappRow | null;
  readonly update: string | null;
  /** A tab is showing this app right now. */
  readonly open: boolean;
  readonly installable: boolean;
  readonly refusal: string | null;
  readonly capabilities: readonly string[];
  readonly publisher: MiniappRow["publisher"];
  readonly sizeBytes: number;
  readonly denials: readonly MiniappRow["denials"][number][];
}

function installedApp(
  miniapp: MiniappRow,
  entry: CatalogueMiniappRow | undefined,
  openIds: ReadonlySet<string>,
): MiniappAppView {
  return {
    id: miniapp.id,
    name: miniapp.name,
    description: miniapp.description ?? entry?.description ?? null,
    version: miniapp.version,
    status: miniapp.update === null ? "installed" : "update",
    installed: miniapp,
    catalogue: entry ?? null,
    update: miniapp.update?.version ?? null,
    open: openIds.has(miniapp.id),
    installable: true,
    refusal: entry?.refusal ?? null,
    capabilities: miniapp.capabilities,
    publisher: miniapp.publisher,
    sizeBytes: entry?.sizeBytes ?? 0,
    denials: miniapp.denials,
  };
}

function catalogueApp(entry: CatalogueMiniappRow): MiniappAppView {
  const unavailable = !entry.trusted || entry.platform.state === "unavailable";
  return {
    id: entry.id,
    name: entry.name,
    description: entry.description,
    version: entry.version,
    status: unavailable ? "unavailable" : "available",
    installed: null,
    catalogue: entry,
    update: null,
    open: false,
    installable: !unavailable,
    refusal:
      entry.refusal ?? (entry.platform.state === "unavailable" ? entry.platform.reason : null),
    capabilities: entry.capabilities,
    publisher: entry.publisher,
    sizeBytes: entry.sizeBytes,
    denials: [],
  };
}

/** Merge the two superapp lists into one row per app. */
export function miniappApps(
  miniapps: readonly MiniappRow[],
  catalogue: readonly CatalogueMiniappRow[],
  openMiniappIds: readonly string[] = [],
): readonly MiniappAppView[] {
  const entries = new Map(catalogue.map((entry) => [entry.id, entry]));
  const openIds = new Set(openMiniappIds);
  const merged = new Map<string, MiniappAppView>();
  for (const miniapp of miniapps)
    merged.set(miniapp.id, installedApp(miniapp, entries.get(miniapp.id), openIds));
  for (const entry of catalogue) {
    if (!merged.has(entry.id)) merged.set(entry.id, catalogueApp(entry));
  }
  return [...merged.values()];
}

export function matchesMiniappQuery(app: MiniappAppView, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return true;
  return `${app.name} ${app.id} ${app.description ?? ""}`.toLowerCase().includes(needle);
}

/** One sentence for the record header and the `State` row. */
export function miniappStatusSentence(app: MiniappAppView): string {
  if (app.status === "update") {
    return `Installed v${app.version} · update to v${app.update ?? "a newer version"}`;
  }
  if (app.status === "installed") return `Installed · v${app.version}`;
  if (app.status === "unavailable") return "Not available on this superapp";
  return `Available · v${app.version}`;
}
