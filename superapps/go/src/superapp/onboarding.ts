/**
 * Whether this phone has finished, started, or never seen the first-run wizard.
 *
 * One key in the shell's own profile store, beside the theme and density choices:
 * `suite-go:shell:first-run`. It carries `started` once the wizard is first shown and
 * `done` when the person leaves it. A missing key is a profile from before the wizard
 * existed, so the superapp inspects the profile before deciding: a phone with documents, a
 * theme choice or installed apps is an upgrade and is marked done without asking again.
 *
 * Reset Suite clears every `suite-go:` key, which removes this one and makes the next
 * launch a first run again. A started-but-unfinished profile keeps the wizard on a
 * relaunch, even after a theme choice or the tabs and Screens a previous launch wrote.
 */

export const FIRST_RUN_KEY = "suite-go:shell:first-run";

/** The value an unfinished run carries, so a relaunch does not mistake it for an upgrade. */
const STARTED = "started";

/** The value a completed profile carries. */
const COMPLETED = "done";

export type FirstRunRecord = "new" | "started" | "done";

/** Which surface a record and (when needed) the profile evidence call for. */
export type FirstRunDecision = "chrome" | "wizard" | "inspect";

/** What the profile holds that says it was set up before this build knew the wizard. */
export interface ProfileEvidence {
  readonly hasDocuments: boolean;
  readonly hasTheme: boolean;
  readonly hasMiniapps: boolean;
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function storage(): StorageLike | undefined {
  return typeof localStorage === "undefined" ? undefined : localStorage;
}

/** The raw onboarding record, tolerating a missing or hand-edited value. */
export function firstRunRecord(source: StorageLike | undefined = storage()): FirstRunRecord {
  const value = source?.getItem(FIRST_RUN_KEY);
  if (value === COMPLETED) return "done";
  if (value === STARTED) return "started";
  return "new";
}

/** True until the wizard records its one completion. */
export function readFirstRun(source: StorageLike | undefined = storage()): boolean {
  return firstRunRecord(source) !== "done";
}

/**
 * A profile from before the wizard is already set up.
 *
 * Documents, a chosen theme or installed apps each prove the phone was in use. The
 * density key is deliberately not counted: the shell paints it on every launch, a
 * fresh install included.
 */
export function isExistingProfile(evidence: ProfileEvidence): boolean {
  return evidence.hasDocuments || evidence.hasTheme || evidence.hasMiniapps;
}

/**
 * The surface one record calls for.
 *
 * `null` evidence is the keyless moment before documents and miniapps are read; the
 * superapp has to inspect before it can choose. A started record wins over evidence:
 * a theme chosen, or tabs written, during setup must not turn a relaunch into an
 * upgrade.
 */
export function firstRunDecision(
  record: FirstRunRecord,
  evidence: ProfileEvidence | null,
): FirstRunDecision {
  if (record === "done") return "chrome";
  if (record === "started") return "wizard";
  if (evidence === null) return "inspect";
  return isExistingProfile(evidence) ? "chrome" : "wizard";
}

/** What a failed document probe leaves: an existing profile goes to chrome, a bare one stays open. */
export type FailedProbeDecision = "chrome" | "inspect";

/**
 * The upgrade decision when the document store did not answer.
 *
 * Documents are only one of the three signals. A chosen theme or an installed
 * miniapp already proves the phone was set up, so a blocked store must not push an
 * existing profile into setup. Only a profile with no other evidence is left
 * undecided, and the shell shows a retryable screen for it.
 */
export function probeFailureDecision(
  evidence: Pick<ProfileEvidence, "hasTheme" | "hasMiniapps">,
): FailedProbeDecision {
  return evidence.hasTheme || evidence.hasMiniapps ? "chrome" : "inspect";
}

/** Record that the wizard is on screen, without claiming it finished. */
export function markFirstRunStarted(target: StorageLike | undefined = storage()): void {
  if (firstRunRecord(target) === "done") return;
  target?.setItem(FIRST_RUN_KEY, STARTED);
}

/** Record completion. The only write that closes the wizard for good. */
export function completeFirstRun(target: StorageLike | undefined = storage()): void {
  target?.setItem(FIRST_RUN_KEY, COMPLETED);
}
