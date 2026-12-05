import type { PackInstallProgress } from "@suite/miniapp/contracts";
/**
 * A pack install's progress, in the words a person reads.
 *
 * The component draws a determinate bar only while the total is real, an indeterminate
 * one otherwise, and always names the stage in text. It never shows a spinner alone and
 * keeps one height so a moving install does not move the card around it.
 */
export declare function formatBytes(bytes: number): string;
/** The stage as one sentence, and the reason when it failed. */
export declare function installProgressText(progress: PackInstallProgress): string;
/** The fraction of the download that is known, or null when it is not. */
export declare function installProgressFraction(progress: PackInstallProgress): number | null;
export interface PackInstallProgressProps {
    readonly progress: PackInstallProgress;
    /**
     * The app's name, read before the stage in the live region.
     *
     * Four installs run at once in the first run; "Downloading 3.0 MB" alone does not say
     * which app moved. The visible text stays the stage; the name is for the live region.
     */
    readonly label?: string;
}
export declare function PackInstallProgress({ progress, label }: PackInstallProgressProps): import("react").JSX.Element;
//# sourceMappingURL=PackInstallProgress.d.ts.map