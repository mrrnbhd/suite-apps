/**
 * One miniapp install's progress.
 *
 * A superapp reports the stages it actually reaches, in order: download, verify, extract,
 * consent and done. A failure names the stage that stopped it, so a superapp surface can say
 * "Extraction failed" rather than only that the install did not finish. The superapp that
 * runs the install owns the numbers; a view never invents a percentage.
 */
export const MINIAPP_INSTALL_STAGES = [
  "download",
  "verify",
  "extract",
  "consent",
  "done",
  "failed",
] as const;

export type MiniappInstallStage = (typeof MINIAPP_INSTALL_STAGES)[number];

/** A stage a failure can come from. */
export type MiniappInstallFailedStage = Exclude<MiniappInstallStage, "failed" | "done">;

export interface MiniappInstallProgress {
  readonly stage: MiniappInstallStage;
  /** Bytes received in `download`; absent until the first byte is known. */
  readonly receivedBytes?: number;
  /**
   * The archive size the catalogue displayed, in bytes.
   *
   * Absent when the superapp does not know it. A determinate bar is drawn only when this is
   * present, so a percentage never appears before the total is real.
   */
  readonly totalBytes?: number;
  /** Files the `extract` stage writes, when the superapp knows the count. */
  readonly files?: number;
  /** The stage's sentence, and on `failed` the reason it stopped. */
  readonly detail?: string;
  /** The stage that stopped the install; present only when `stage` is `failed`. */
  readonly failedStage?: MiniappInstallFailedStage;
}

/**
 * One progress update as a superapp sends it to the surface that started the install.
 *
 * `progress` is null when the install stopped without a stage to show, for example when
 * the person cancels the confirmation. The update still names the miniapp, so the surface
 * can clear exactly that row and leave another concurrent install alone.
 */
export interface MiniappInstallProgressUpdate {
  readonly miniappId: string;
  readonly version: string;
  readonly progress: MiniappInstallProgress | null;
}
