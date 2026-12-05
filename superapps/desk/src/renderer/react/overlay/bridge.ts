import type { MiniappInstallProgressUpdate } from "@suite/miniapp/contracts";
import type {
  BackupActionResult,
  BackupInspectResult,
  BackupRestoreRequest,
  BackupRestoreResult,
  BackupSelectionView,
  OverlayAction,
  OverlayClosedMessage,
  OverlayCommandRequest,
  OverlayDescriptor,
  ResetSuiteResult,
} from "../../../shared.js";

/**
 * The overlay bridge as this page's React tree sees it.
 *
 * The preload spells these methods out by hand and the main process answers them. The
 * page draws one descriptor, returns one action or one close reason, and never names a
 * document, a path or a miniapp.
 */
export interface OverlayApi {
  /** The row the person chose. The superapp hides the overlay first, then acts. */
  action(action: OverlayAction): Promise<unknown>;
  /** Escape, a click away, or a lost window. */
  closed(reason: OverlayClosedMessage["reason"]): Promise<unknown>;
  /**
   * The Command Surface's live source proxy.
   *
   * One validated request goes to main, which owns discovery, consent, ranking, recency
   * and every provider call. A rejected call is the surface's own message.
   */
  command(request: OverlayCommandRequest): Promise<unknown>;
  backupExport(passphrase: string): Promise<BackupActionResult>;
  backupChoose(): Promise<BackupSelectionView | null>;
  backupInspect(token: string, passphrase: string): Promise<BackupInspectResult>;
  backupRestore(request: BackupRestoreRequest): Promise<BackupRestoreResult>;
  reset(): Promise<ResetSuiteResult>;
  onShow(listener: (descriptor: OverlayDescriptor) => void): void;
  onHide(listener: () => void): void;
  /** The stage of a Settings install; call the result to stop listening. */
  onInstallProgress(listener: (update: MiniappInstallProgressUpdate) => void): () => void;
}
