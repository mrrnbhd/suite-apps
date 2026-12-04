import type { PackStatus } from "./PackCard.js";
import type { CataloguePackRow, PackRow } from "./types.js";

/**
 * One app, merged from the installed list and the catalogue list.
 *
 * Home, the catalogue and Settings → Packs all read this shape. The installed row wins
 * because it is the app a person already has; a catalogue entry for the same id fills in
 * the description, the archive size and a refusal without drawing a second card.
 */
export interface PackAppView {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly version: string;
  readonly status: PackStatus;
  readonly installed: PackRow | null;
  readonly catalogue: CataloguePackRow | null;
  readonly update: string | null;
  /** A tab is showing this app right now. */
  readonly open: boolean;
  readonly installable: boolean;
  readonly refusal: string | null;
  readonly capabilities: readonly string[];
  readonly publisher: PackRow["publisher"];
  readonly sizeBytes: number;
  readonly denials: readonly PackRow["denials"][number][];
}

function installedApp(
  pack: PackRow,
  entry: CataloguePackRow | undefined,
  openIds: ReadonlySet<string>,
): PackAppView {
  return {
    id: pack.id,
    name: pack.name,
    description: pack.description ?? entry?.description ?? null,
    version: pack.version,
    status: pack.update === null ? "installed" : "update",
    installed: pack,
    catalogue: entry ?? null,
    update: pack.update?.version ?? null,
    open: openIds.has(pack.id),
    installable: true,
    refusal: entry?.refusal ?? null,
    capabilities: pack.capabilities,
    publisher: pack.publisher,
    sizeBytes: entry?.sizeBytes ?? 0,
    denials: pack.denials,
  };
}

function catalogueApp(entry: CataloguePackRow): PackAppView {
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
      entry.refusal ??
      (entry.platform.state === "unavailable" ? entry.platform.reason : null),
    capabilities: entry.capabilities,
    publisher: entry.publisher,
    sizeBytes: entry.sizeBytes,
    denials: [],
  };
}

/** Merge the two host lists into one row per app. */
export function packApps(
  packs: readonly PackRow[],
  catalogue: readonly CataloguePackRow[],
  openPackIds: readonly string[] = [],
): readonly PackAppView[] {
  const entries = new Map(catalogue.map((entry) => [entry.id, entry]));
  const openIds = new Set(openPackIds);
  const merged = new Map<string, PackAppView>();
  for (const pack of packs)
    merged.set(pack.id, installedApp(pack, entries.get(pack.id), openIds));
  for (const entry of catalogue) {
    if (!merged.has(entry.id)) merged.set(entry.id, catalogueApp(entry));
  }
  return [...merged.values()];
}

export function matchesPackQuery(app: PackAppView, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return true;
  return `${app.name} ${app.id} ${app.description ?? ""}`
    .toLowerCase()
    .includes(needle);
}

/** One sentence for the record header and the `State` row. */
export function packStatusSentence(app: PackAppView): string {
  if (app.status === "update") {
    return `Installed v${app.version} · update to v${app.update ?? "a newer version"}`;
  }
  if (app.status === "installed") return `Installed · v${app.version}`;
  if (app.status === "unavailable") return "Not available on this host";
  return `Available · v${app.version}`;
}
