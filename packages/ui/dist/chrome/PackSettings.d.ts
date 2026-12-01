import { type PackLibraryProps } from "./PackLibrary.js";
import type { ChromeTheme, ScreenSummary, ThemeChoice, ThemeChoiceRow } from "./types.js";
export declare const packSettingsSections: readonly ["appearance", "home", "packs"];
export type PackSettingsSection = (typeof packSettingsSections)[number];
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
    readonly onSection: (section: PackSettingsSection) => void;
    readonly onClose: () => void;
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
export declare function PackSettings({ open, section, theme, themeChoices, screens, library, onSection, onClose, onSetTheme, onOpenScreen, onSetHomeScreen, }: PackSettingsProps): import("react").JSX.Element;
//# sourceMappingURL=PackSettings.d.ts.map