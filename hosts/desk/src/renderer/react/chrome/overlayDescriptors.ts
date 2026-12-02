import type { PackSettingsSection } from "@suite/ui/chrome";
import type {
  OverlayDescriptor,
  OverlayRelayView,
  RelayView,
  ShellState,
} from "../../../shared.js";
import { toCatalogueRows, toPackRows } from "./hostProps.js";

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

export function settingsDescriptor(
  state: ShellState,
  section: PackSettingsSection,
): SettingsOverlayDescriptor {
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
        catalogue: toCatalogueRows(state),
        cataloguePresent: state.catalogue.length > 0,
        catalogueSource: state.catalogueSource,
      },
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
