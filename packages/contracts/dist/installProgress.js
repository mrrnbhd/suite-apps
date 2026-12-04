/**
 * One pack install's progress.
 *
 * A host reports the stages it actually reaches, in order: download, verify, extract,
 * consent and done. A failure names the stage that stopped it, so a host surface can say
 * "Extraction failed" rather than only that the install did not finish. The host that
 * runs the install owns the numbers; a view never invents a percentage.
 */
export const PACK_INSTALL_STAGES = [
    "download",
    "verify",
    "extract",
    "consent",
    "done",
    "failed",
];
//# sourceMappingURL=installProgress.js.map