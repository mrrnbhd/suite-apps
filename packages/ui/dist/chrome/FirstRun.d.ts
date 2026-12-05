import type { PackInstallProgress as PackInstallProgressValue } from "@suite/miniapp/contracts";
import { type Density, type ThemeMode } from "@suite/theme";
import type { PackStatus } from "./PackCard.js";
/**
 * First run.
 *
 * A host surface, not a pack and not a Screen: choose the apps, choose how Suite looks, watch
 * them install, then hand the person to an empty Home. The host owns the catalogue, the theme
 * and the installer; this component owns the question and its progress.
 *
 * The composition is the Margin direction: the working column is the step, the 400px margin
 * carries the chosen apps and the action, and neither scrolls the other. At phone the margin
 * becomes a section under the work on Look and the action moves to a fixed bar. Every app row
 * shows only its mark, name, version and one catalogue sentence; the publisher, fingerprint,
 * pack id and access live behind Details.
 */
export type FirstRunStep = "apps" | "appearance" | "install";
export type FirstRunMode = ThemeMode | "system";
/** What the host knows about the verified catalogue when the wizard paints. */
export type FirstRunCatalogueState = "loading" | "ready" | "error";
export interface FirstRunPack {
    readonly id: string;
    readonly name: string;
    readonly description?: string;
    readonly version?: string;
    readonly status?: PackStatus;
    /** What the catalogue showed: who signed it and which capabilities it declares. */
    readonly publisher?: string;
    /** The publisher key fingerprint the catalogue showed, when the host has one. */
    readonly publisherFingerprint?: string;
    readonly capabilities?: readonly string[];
}
export interface FirstRunTheme {
    readonly preset: string;
    /** `system` keeps following the OS; the host resolves light or dark for the paint. */
    readonly mode: FirstRunMode;
    readonly density: Density;
}
export interface FirstRunInstall {
    readonly id: string;
    readonly ok: boolean;
    readonly detail: string;
}
export interface FirstRunRow {
    readonly id: string;
    readonly state: "queued" | "installing" | "installed" | "failed";
    readonly detail: string;
}
export interface FirstRunProps {
    readonly packs: readonly FirstRunPack[];
    readonly theme: FirstRunTheme;
    readonly onThemeChange: (theme: FirstRunTheme) => void;
    /** Install one pack. The component calls these concurrently, one per selected pack. */
    readonly onInstall: (id: string) => Promise<FirstRunInstall>;
    /** The stage each install is at, by pack id; absent when the host has none. */
    readonly installProgress?: (packId: string) => PackInstallProgressValue | null;
    /** Leave the wizard. The host shows the empty Home only after this returns. */
    readonly onComplete: () => void | Promise<void>;
    /**
     * The catalogue's state. `loading` and `error` replace the picker, and an unknown
     * catalogue cannot be completed: the host would be recording a setup nobody reviewed.
     */
    readonly catalogueState?: FirstRunCatalogueState;
    /** The catalogue's own refusal sentence, shown verbatim in the error state. */
    readonly catalogueError?: string | null;
    /** Read the catalogue again from the apps step. */
    readonly onRefreshCatalogue?: () => void;
    /** Story and resumed-flow seams; the host omits both on a fresh install. */
    readonly initialStep?: FirstRunStep;
    readonly initialSelected?: readonly string[];
    readonly initialRows?: readonly FirstRunRow[];
}
export declare function FirstRun({ packs, theme, onThemeChange, onInstall, installProgress, onComplete, catalogueState, catalogueError, onRefreshCatalogue, initialStep, initialSelected, initialRows, }: FirstRunProps): import("react").JSX.Element;
//# sourceMappingURL=FirstRun.d.ts.map