/**
 * One pack install's progress.
 *
 * A host reports the stages it actually reaches, in order: download, verify, extract,
 * consent and done. A failure names the stage that stopped it, so a host surface can say
 * "Extraction failed" rather than only that the install did not finish. The host that
 * runs the install owns the numbers; a view never invents a percentage.
 */
export declare const PACK_INSTALL_STAGES: readonly ["download", "verify", "extract", "consent", "done", "failed"];
export type PackInstallStage = (typeof PACK_INSTALL_STAGES)[number];
/** A stage a failure can come from. */
export type PackInstallFailedStage = Exclude<PackInstallStage, "failed" | "done">;
export interface PackInstallProgress {
    readonly stage: PackInstallStage;
    /** Bytes received in `download`; absent until the first byte is known. */
    readonly receivedBytes?: number;
    /**
     * The archive size the catalogue displayed, in bytes.
     *
     * Absent when the host does not know it. A determinate bar is drawn only when this is
     * present, so a percentage never appears before the total is real.
     */
    readonly totalBytes?: number;
    /** Files the `extract` stage writes, when the host knows the count. */
    readonly files?: number;
    /** The stage's sentence, and on `failed` the reason it stopped. */
    readonly detail?: string;
    /** The stage that stopped the install; present only when `stage` is `failed`. */
    readonly failedStage?: PackInstallFailedStage;
}
/**
 * One progress update as a host sends it to the surface that started the install.
 *
 * `progress` is null when the install stopped without a stage to show, for example when
 * the person cancels the confirmation. The update still names the pack, so the surface
 * can clear exactly that row and leave another concurrent install alone.
 */
export interface PackInstallProgressUpdate {
    readonly packId: string;
    readonly version: string;
    readonly progress: PackInstallProgress | null;
}
//# sourceMappingURL=installProgress.d.ts.map