import type { PackInstallProgress } from "@suite/contracts";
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
}
export declare function PackInstallProgress({ progress }: PackInstallProgressProps): import("react").JSX.Element;
//# sourceMappingURL=PackInstallProgress.d.ts.map