/**
 * Whether this phone has finished the first-run wizard.
 *
 * One key in the shell's own profile store, beside the theme and density choices:
 * `suite-go:shell:first-run`. It is written only when the person leaves the wizard,
 * so a fresh install starts with no key and a relaunch in the middle of setup asks
 * again from the first step. Reset Suite clears every `suite-go:` key, which removes
 * this one and makes the next launch a first run again.
 *
 * A missing, unreadable or unexpected value is a first run: asking again is the
 * harmless direction, and the wizard never blocks the shell permanently.
 */

export const FIRST_RUN_KEY = "suite-go:shell:first-run";

/** The value a completed profile carries. */
const COMPLETED = "done";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function storage(): StorageLike | undefined {
  return typeof localStorage === "undefined" ? undefined : localStorage;
}

/** True until the wizard records its one completion. */
export function readFirstRun(source: StorageLike | undefined = storage()): boolean {
  return source?.getItem(FIRST_RUN_KEY) !== COMPLETED;
}

/** Record completion. The only write this module makes. */
export function completeFirstRun(target: StorageLike | undefined = storage()): void {
  target?.setItem(FIRST_RUN_KEY, COMPLETED);
}
