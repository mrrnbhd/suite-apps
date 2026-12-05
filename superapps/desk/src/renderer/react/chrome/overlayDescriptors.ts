import type { PackSettingsSection } from "@suite/ui/chrome";
import type {
  OverlayDescriptor,
  OverlayRelayView,
  RelayView,
  ShellState,
} from "../../../shared.js";
import { refusalActionLabel, toCatalogueRows, toPackRows } from "./hostProps.js";

/**
 * Build the two full-surface descriptors from the chrome's own snapshot.
 *
 * The payload is display data only. Settings gets the resolved theme, the palettes the
 * host offers, every Screen in the manager's list and the same pack rows a Screen or the
 * inline surface draws. Sync gets the relay fields its panel prints. Neither carries a
 * document, a path, a callback or a pack's bytes; the overlay answers with one action.
 */

export type SettingsOverlayDescriptor = Extract<OverlayDescriptor, { kind: "settings" }>;
export type SyncOverlayDescriptor = Extract<OverlayDescriptor, { kind: "sync" }>;
export type CommandOverlayDescriptor = Extract<OverlayDescriptor, { kind: "command" }>;

export function settingsDescriptor(
  state: ShellState,
  section: PackSettingsSection,
  focusPackId: string | null = null,
): SettingsOverlayDescriptor {
  const catalogue = toCatalogueRows(state);
  return {
    kind: "settings",
    trigger: "settings",
    payload: {
      section,
      theme: {
        preset: state.theme.preset,
        mode: state.theme.mode,
        source: state.theme.source,
        density: state.theme.density,
      },
      themeChoices: state.themeChoices,
      screens: state.screenList,
      library: {
        packs: toPackRows(state),
        catalogue,
        cataloguePresent: state.catalogue.length > 0,
        catalogueSource: state.catalogueSource,
        openPackIds: state.tabs.filter((tab) => tab.kind === "pack").map((tab) => tab.packId),
        // The host's own words for a refusal; the overlay rebuilds the function.
        refusalLabels: Object.fromEntries(
          catalogue.map((row) => [row.id, refusalActionLabel(row)]),
        ),
      },
      ...(state.installNotice === undefined ? {} : { installNotice: state.installNotice }),
      focusPackId,
    },
  };
}

/** The relay fields the sync panel draws, and nothing the panel does not show. */
export function relayForOverlay(relay: RelayView): OverlayRelayView {
  return {
    state: relay.state,
    on: relay.on,
    address: relay.address,
    fingerprint: relay.fingerprint,
    code: relay.code,
    restartCount: relay.restartCount,
    lastError: relay.lastError,
  };
}

export function syncDescriptor(relay: RelayView): SyncOverlayDescriptor {
  return {
    kind: "sync",
    trigger: "sync",
    payload: { relay: relayForOverlay(relay) },
  };
}

/**
 * The Command Surface descriptor.
 *
 * Display-only: the pack the surface starts on, if a pack tab is active. The surface
 * asks for its listing and search over `OVERLAY_IPC.command`; a full-window surface
 * needs no anchor because it covers the content area itself.
 */
export function commandDescriptor(activePackId: string | null): CommandOverlayDescriptor {
  return { kind: "command", trigger: "command", payload: { activePackId } };
}
