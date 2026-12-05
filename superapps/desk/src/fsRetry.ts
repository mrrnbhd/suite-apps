/**
 * Filesystem calls that survive a Windows sharing violation for a moment.
 *
 * On Windows a file or directory is locked while another handle is open, and an
 * antivirus scanner or a just-closed miniapp view can hold it for a fraction of a
 * second. `rename` and `rm` answer `EPERM`, `EACCES`, `EBUSY` or `ENOTEMPTY`
 * instead of waiting, which is a transient condition rather than a refusal.
 * Retrying a bounded number of times with a short backoff makes a miniapp reinstall
 * or uninstall succeed without forking the install layout into a Windows-only
 * path. A genuinely read-only file still fails with the last error.
 *
 * Nothing here throws a different error or swallows one: the caller receives the
 * final failure and keeps its own refusal sentence.
 */

export interface RetryFsOptions {
  /** Total attempts, including the first. */
  readonly attempts?: number;
  /** The first wait. Each later wait doubles it, capped by `maxDelayMs`. */
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  /** Perform a wait; tests replace this so a retry test is not slow. */
  readonly sleep?: (delayMs: number) => Promise<void>;
  /** Whether one error is the transient kind. Tests may narrow it. */
  readonly isRetryable?: (error: unknown) => boolean;
}

/** The errno codes a Windows sharing violation reports through Node. */
const TRANSIENT_CODES = new Set(["EBUSY", "EPERM", "EACCES", "ENOTEMPTY"]);

export function isTransientFsError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  const code = (error as { readonly code?: unknown }).code;
  return typeof code === "string" && TRANSIENT_CODES.has(code);
}

function defaultSleep(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}

/**
 * Run one filesystem operation, retrying only a transient sharing violation.
 *
 * A non-transient error is rethrown at once. A transient error after the last
 * attempt is rethrown too, so a caller's `catch` still sees `EPERM` rather than
 * a generic timeout.
 */
export async function retryFs<T>(
  operation: () => Promise<T>,
  options: RetryFsOptions = {},
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 6);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 50);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 800);
  const sleep = options.sleep ?? defaultSleep;
  const retryable = options.isRetryable ?? isTransientFsError;

  let delay = baseDelayMs;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= attempts || !retryable(error)) throw error;
      await sleep(delay);
      delay = Math.min(maxDelayMs, delay * 2);
    }
  }
}
