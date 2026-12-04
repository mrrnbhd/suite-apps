import { type ReactNode } from "react";
import { type PackLibraryProps } from "./PackLibrary.js";
import type { ChromeTheme, ScreenSummary, ThemeChoice, ThemeChoiceRow } from "./types.js";
export declare const packSettingsSections: readonly ["appearance", "home", "packs", "data"];
export type PackSettingsSection = (typeof packSettingsSections)[number];
/** One installed pack a backup records, so the catalogue can reinstall it. */
export interface BackupInstalledPackView {
    readonly id: string;
    readonly publisher: string;
    readonly version: string;
    readonly capabilities: readonly string[];
}
/** What a decrypted backup contains. The host decrypts; this surface only draws it. */
export interface BackupSummaryView {
    readonly createdAt: number;
    readonly bytes: number;
    readonly documents: number;
    readonly packFiles: number;
    readonly state: number;
    readonly identity: number;
    readonly installedPacks: readonly BackupInstalledPackView[];
}
/** The Backup section's data and actions. Absent means the host does not serve it. */
export interface PackSettingsDataProps {
    readonly busy: boolean;
    /** A host sentence from the last backup action. It never carries a passphrase. */
    readonly notice: string | null;
    /** The chosen file, before (`summary: null`) and after it is decrypted. */
    readonly selected: {
        readonly name: string;
        readonly summary: BackupSummaryView | null;
    } | null;
    readonly onExport: (passphrase: string) => void;
    readonly onChooseRestore: () => void;
    readonly onInspect: (passphrase: string) => void;
    readonly onRestore: (options: {
        readonly passphrase: string;
        readonly includeIdentity: boolean;
        readonly confirmReplace: boolean;
    }) => void;
    readonly onCancelRestore: () => void;
    /** A wipe is in flight; the confirm control and the entry point are disabled. */
    readonly resetBusy: boolean;
    /** A host sentence about a failed reset. A success restarts the host instead. */
    readonly resetNotice: string | null;
    /** Remove this installation's data. The host relaunches into first run. */
    readonly onReset: () => void;
}
export interface PackSettingsProps {
    readonly open: boolean;
    readonly section: PackSettingsSection;
    readonly theme: ChromeTheme;
    /** The palettes the host offers, resolved so labels cannot drift. */
    readonly themeChoices: readonly ThemeChoiceRow[];
    /** Every Screen on this device, for the Home role. */
    readonly screens: readonly ScreenSummary[];
    /** The same library a Screen can hold; the host owns its data and actions. */
    readonly library: PackLibraryProps;
    /** The app a toast asked to show. The Ledger selects it and focuses its record. */
    readonly focusPackId?: string | null;
    /** Host chrome drawn inside the dialog: the install toast. */
    readonly toast?: ReactNode;
    /** The encrypted backup section, or absent when this host does not serve one. */
    readonly data?: PackSettingsDataProps;
    readonly onSection: (section: PackSettingsSection) => void;
    readonly onClose: () => void;
    /**
     * The control that opened Settings, so closing it puts the keyboard back there.
     *
     * The host passes the element it actually used — the bar's Settings button — rather than
     * this surface looking up a button by id. Null means the host opened it from a route that
     * owns its own focus return (a menu, the picker or the Command Surface).
     */
    readonly returnFocusTo?: HTMLElement | null;
    readonly onSetTheme: (choice: ThemeChoice) => void;
    readonly onOpenScreen: (screenId: string) => void;
    readonly onSetHomeScreen: (screenId: string) => void;
}
/**
 * The host Settings surface.
 *
 * Appearance is host state, Home is a role over the Screen set, and Packs is the same
 * catalogue widget a Screen can hold. It draws the snapshot it is given and calls a callback;
 * it never keeps a preference or a document here.
 */
export declare function PackSettings({ open, section, theme, themeChoices, screens, library, focusPackId, toast, data, onSection, onClose, returnFocusTo, onSetTheme, onOpenScreen, onSetHomeScreen, }: PackSettingsProps): import("react").JSX.Element;
//# sourceMappingURL=PackSettings.d.ts.map