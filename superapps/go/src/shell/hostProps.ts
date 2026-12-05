import type { SuiteWidget, SuiteWidgetSize } from "@suite/miniapp/contracts";
import {
  createWidgetRegistry,
  isScreenRow,
  MAX_SCREEN_PLACEMENTS,
  type Screen,
  type ScreenEntryLayout,
  type SuiteScreenRowItem,
  type SuiteScreenWidget,
  screenLayout,
  sizeCells,
  type WidgetRegistry,
} from "@suite/miniapp/screens";
import {
  type CataloguePackRow,
  type ChromeTab,
  type FirstRunPack,
  type HostTab,
  hasPackMark,
  type PackDenial,
  PackMark,
  type PackPublisher,
  type PackRow,
  type ScreenChoice,
  type ScreenDetail,
  type ScreenEntry,
  type ScreenPack,
  type ScreenRow,
  type ScreenWidget,
  type ScreenWidgetField,
} from "@suite/ui/chrome";
import { createElement } from "react";
import { FIRST_PARTY_PUBLISHER_ID } from "../contract/index.js";
import type { CatalogueEntry } from "../host/catalogue.js";
import type { InstalledPack } from "../host/packs.js";
import { GO_APPS_WIDGET, GO_HOST_APP_ID, GO_HOST_APP_NAME } from "../host/screens.js";

/**
 * Map Go's host snapshot into the shared chrome's view types.
 *
 * The surfaces take rows, not a store: the host resolves which catalogue version is
 * the highest, which update a pack may take, which capability words a denial uses and
 * how a Screen lays out. Keeping that here means the shared package learns nothing
 * about Go's state shape, and the container still names no domain.
 */

const CONSENT_LABELS: Readonly<Record<string, string>> = {
  recents: "recent files",
  notifications: "reminders",
  documents: "documents",
  files: "pack files",
  network: "network",
  "identity.pack": "identity",
};

export function consentLabel(capability: string): string {
  return CONSENT_LABELS[capability] ?? capability;
}

/**
 * A pack tab wears the app's own official mark; a Screen keeps the fallback dot.
 *
 * A third-party pack has no artwork in the shared registry, so it keeps the dot
 * the strip has always drawn rather than an invented glyph.
 */
function tabIcon(tab: ChromeTab) {
  if (tab.kind !== "pack" || !hasPackMark(tab.packId)) return undefined;
  return createElement(PackMark, { id: tab.packId, size: "xs" });
}

/** The shared strip's view of the host's tab list. */
export function toHostTabs(tabs: readonly ChromeTab[]): readonly HostTab[] {
  return tabs.map((tab) => {
    const icon = tabIcon(tab);
    return {
      id: tab.id,
      title: tab.title,
      kind: tab.kind,
      ...(icon === undefined ? {} : { icon }),
    };
  });
}

/** The smallest pack shape Home's empty state reads. */
export function toScreenPacks(packs: readonly InstalledPack[]): readonly ScreenPack[] {
  return packs.map((pack) => ({ id: pack.manifest.id, name: pack.manifest.name }));
}

export interface PublisherViews {
  /** The publisher a pack or catalogue row shows, or null when the host has no key. */
  readonly of: (packId: string) => PackPublisher | null;
}

/**
 * The fingerprint every installed app's row shows.
 *
 * Go verifies every archive against the build's pinned key, and never compares
 * the manifest's `publisher.key` with that pin. An installed row must therefore
 * name the key that actually signed the pack: one pin answers for every app.
 */
export function installedPublisherFingerprints(
  packs: readonly InstalledPack[],
  pinnedFingerprint: string,
): ReadonlyMap<string, string> {
  return new Map(packs.map((pack) => [pack.manifest.id, pinnedFingerprint]));
}

/** One installed pack, with the update, older versions and denials the library draws. */
export function toPackRows(
  packs: readonly InstalledPack[],
  catalogue: readonly CatalogueEntry[],
  publishers: PublisherViews,
  denials: (publisherId: string, packId: string, version: string) => readonly PackDenial[],
): readonly PackRow[] {
  return packs.map((pack) => {
    const id = pack.manifest.id;
    const entry = catalogue.find((candidate) => candidate.id === id);
    const update =
      entry !== undefined && entry.action === "update"
        ? { id: entry.id, version: entry.version }
        : null;
    const publisherId = pack.manifest.publisher?.id ?? FIRST_PARTY_PUBLISHER_ID;

    return {
      id,
      name: pack.manifest.name,
      version: pack.manifest.version,
      description: entry?.description ?? null,
      capabilities: pack.manifest.capabilities,
      source: "installed",
      publisher: publishers.of(id),
      update,
      olderVersions: [],
      denials: denials(publisherId, id, pack.manifest.version),
    };
  });
}

/**
 * Catalogue rows for ids that are not installed.
 *
 * The index is verified as a whole, so a visible row is trusted. It names the
 * publisher id but carries no key, so the fingerprint is unavailable here and the row
 * shows no publisher disclosure rather than an invented one.
 */
export function toCatalogueRows(
  catalogue: readonly CatalogueEntry[],
  installed: readonly InstalledPack[],
): readonly CataloguePackRow[] {
  const installedIds = new Set(installed.map((pack) => pack.manifest.id));
  return catalogue
    .filter((entry) => !installedIds.has(entry.id))
    .map((entry) => ({
      id: entry.id,
      name: entry.name,
      version: entry.version,
      description: entry.description,
      trusted: true,
      refusal: entry.platform.state === "unavailable" ? entry.platform.reason : null,
      publisher: null,
      capabilities: entry.capabilities,
      platform: { state: entry.platform.state, reason: entry.platform.reason },
      sizeBytes: entry.sizeBytes,
    }));
}

/**
 * The verified catalogue as the shared first-run surface draws it.
 *
 * Only the index as a whole reaching this list means a row is trusted, so the
 * wizard never offers a row the library would refuse. The publisher is the
 * index's own id: the index carries no key here, and Go does not invent a
 * fingerprint. An installed row keeps its state so a resumed profile does not
 * preselect an app that is already on the phone.
 */
export function toFirstRunPacks(catalogue: readonly CatalogueEntry[]): readonly FirstRunPack[] {
  return catalogue.map((entry) => {
    const status =
      entry.platform.state === "unavailable"
        ? "unavailable"
        : entry.installedVersion === null
          ? "available"
          : entry.action === "update"
            ? "update"
            : "installed";
    return {
      id: entry.id,
      name: entry.name,
      ...(entry.description === null ? {} : { description: entry.description }),
      version: entry.version,
      status,
      ...(entry.publisher.length === 0 ? {} : { publisher: entry.publisher }),
      capabilities: entry.capabilities,
    };
  });
}

/** The sentence a refused catalogue row's disabled action carries. */
export function refusalActionLabel(entry: Pick<CataloguePackRow, "refusal">): string {
  const refusal = entry.refusal ?? "";
  if (/not available|platform/i.test(refusal)) return "Not available on this phone";
  if (/newer Suite/i.test(refusal)) return "Needs a newer Suite Go";
  return "Cannot install";
}

/** The registry of app widgets declared by the installed packs. */
export function shellWidgetRegistry(packs: readonly InstalledPack[]): WidgetRegistry {
  return createWidgetRegistry(
    packs.map((pack) => ({ appId: pack.manifest.id, widgets: pack.manifest.widgets ?? [] })),
  );
}

/** What edit mode adds for a registry id: the host table wins, then the descriptor. */
export function preferredWidgetSize(registryId: string, registry: WidgetRegistry): SuiteWidgetSize {
  if (registryId === GO_APPS_WIDGET) return "full";
  return registry.resolve(registryId)?.widget.size ?? "2x1";
}

function fieldViews(widget: SuiteWidget): readonly ScreenWidgetField[] {
  return widget.action.fields.map((field) => ({
    id: field.id,
    label: field.label,
    type: field.type,
    required: field.required,
  }));
}

/**
 * Build the Screen the chrome draws.
 *
 * A host id resolves from the host table, an installed pack id from the registry, and
 * anything else is a named placeholder with a sentence. The unknown placement is still
 * in the document; it is not a renderer-side omission.
 */
export function screenDetail(
  screen: Screen,
  packs: readonly InstalledPack[],
  registry: WidgetRegistry = shellWidgetRegistry(packs),
  viewportWidth = 1024,
  keys: readonly string[] = [],
): ScreenDetail {
  const layout = screenLayout(screen, { width: viewportWidth });
  const byIndex = new Map(layout.entries.map((entry) => [entry.index, entry]));
  let rowNumber = 0;
  return {
    id: screen.id,
    name: screen.name,
    available: true,
    narrow: layout.narrow,
    widgets: screen.widgets.map((entry, index) => {
      let fallback: string;
      if (isScreenRow(entry)) {
        rowNumber += 1;
        fallback = `#row-${rowNumber}`;
      } else {
        fallback = entry.registryId;
      }
      return screenEntryView(entry, byIndex.get(index), packs, registry, keys[index] ?? fallback);
    }),
    choices: screenChoices(registry, packs),
    placements: screen.widgets.reduce(
      (count, entry) => count + (isScreenRow(entry) ? entry.items.length : 1),
      0,
    ),
    placementLimit: MAX_SCREEN_PLACEMENTS,
  };
}

function screenEntryView(
  entry: Screen["widgets"][number],
  layout: ScreenEntryLayout | undefined,
  packs: readonly InstalledPack[],
  registry: WidgetRegistry,
  key: string,
): ScreenEntry {
  if (!isScreenRow(entry)) return screenWidgetView(entry, packs, registry, layout);

  const view: ScreenRow = {
    kind: "row",
    registryId: key,
    size: entry.size,
    x: layout?.x ?? entry.x,
    y: layout?.y ?? entry.y,
    w: layout?.w ?? sizeCells(entry.size).w,
    h: layout?.h ?? sizeCells(entry.size).h,
    layout: entry.layout,
    mode: layout?.kind === "row" ? layout.mode : "wrap",
    items: entry.items.map((item) => ({
      weight: item.weight,
      widget: rowItemWidgetView(item, entry.size, packs, registry),
    })),
  };
  return view;
}

function rowItemWidgetView(
  item: SuiteScreenRowItem,
  rowSize: SuiteWidgetSize,
  packs: readonly InstalledPack[],
  registry: WidgetRegistry,
): ScreenWidget {
  return screenWidgetView(
    {
      registryId: item.registryId,
      size: rowSize,
      ...(item.settings === undefined ? {} : { settings: item.settings }),
    },
    packs,
    registry,
  );
}

function screenWidgetView(
  placement: Pick<SuiteScreenWidget, "registryId" | "size"> & {
    readonly settings?: Record<string, string> | undefined;
  },
  packs: readonly InstalledPack[],
  registry: WidgetRegistry,
  layout?: ScreenEntryLayout,
): ScreenWidget {
  const cells = layout === undefined ? {} : { x: layout.x, y: layout.y, w: layout.w, h: layout.h };

  if (placement.registryId === GO_APPS_WIDGET) {
    return {
      ...cells,
      kind: "widget",
      registryId: placement.registryId,
      size: placement.size,
      source: "host",
      title: "Apps",
      appId: GO_HOST_APP_ID,
      appName: GO_HOST_APP_NAME,
      note: "The installed apps, the signed catalogue and Add pack.",
      fields: [],
      settings: [],
      unknownSettings: [],
      issues: [],
    };
  }

  const resolved = registry.resolve(placement.registryId);
  if (resolved === undefined) {
    return {
      ...cells,
      kind: "widget",
      registryId: placement.registryId,
      size: placement.size,
      source: "unknown",
      title: placement.registryId,
      appId: null,
      appName: null,
      note: `${placement.registryId} is not installed here. The placement and its settings stay in this Screen.`,
      fields: [],
      settings: [],
      unknownSettings: Object.keys(placement.settings ?? {}),
      issues: [],
    };
  }

  const pack = packs.find((candidate) => candidate.manifest.id === resolved.appId);
  const appName = pack?.manifest.name ?? resolved.appId;
  const resolution = registry.settings(placement.registryId, placement.settings ?? {});

  return {
    ...cells,
    kind: "widget",
    registryId: placement.registryId,
    size: placement.size,
    source: "app",
    title: resolved.widget.title,
    appId: resolved.appId,
    appName,
    note: `Sending a capture to ${appName} is not available in this build yet.`,
    fields: fieldViews(resolved.widget),
    settings: resolved.settings.map((setting) => ({
      id: setting.id,
      label: setting.label,
      value: resolution.settings[setting.id] ?? "",
    })),
    unknownSettings: resolution.unknownSettings,
    issues: resolution.issues.map((issue) =>
      issue.path.length === 0 ? issue.message : `${issue.path}: ${issue.message}`,
    ),
  };
}

/** Everything edit mode may add: the host widget first, then each installed app's own. */
export function screenChoices(
  registry: WidgetRegistry,
  packs: readonly InstalledPack[],
): readonly ScreenChoice[] {
  const seen = new Set<string>();
  const choices: ScreenChoice[] = [
    {
      registryId: GO_APPS_WIDGET,
      title: "Apps",
      source: "host",
      appId: GO_HOST_APP_ID,
      appName: GO_HOST_APP_NAME,
      size: "full",
    },
  ];
  seen.add(GO_APPS_WIDGET);

  for (const resolved of registry.widgets) {
    if (seen.has(resolved.registryId)) continue;
    seen.add(resolved.registryId);
    choices.push({
      registryId: resolved.registryId,
      title: resolved.widget.title,
      source: "app",
      appId: resolved.appId,
      appName:
        packs.find((pack) => pack.manifest.id === resolved.appId)?.manifest.name ?? resolved.appId,
      size: resolved.widget.size,
    });
  }

  return choices;
}
