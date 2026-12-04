import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * A pack install's progress, in the words a person reads.
 *
 * The component draws a determinate bar only while the total is real, an indeterminate
 * one otherwise, and always names the stage in text. It never shows a spinner alone and
 * keeps one height so a moving install does not move the card around it.
 */
export function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0)
        return "";
    if (bytes < 1024)
        return `${bytes} B`;
    if (bytes < 1024 * 1024)
        return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
const FAILED_LABEL = {
    download: "Download",
    verify: "Verification",
    extract: "Extraction",
    consent: "Consent",
};
function amount(bytes) {
    return formatBytes(bytes) || "0 B";
}
/** The stage as one sentence, and the reason when it failed. */
export function installProgressText(progress) {
    switch (progress.stage) {
        case "download": {
            const total = progress.totalBytes;
            if (total === undefined || total <= 0)
                return "Downloading the app";
            const received = progress.receivedBytes ?? 0;
            return `Downloading ${amount(received)} of ${amount(total)}`;
        }
        case "verify":
            return "Verifying the signature";
        case "extract":
            return progress.files === undefined
                ? "Extracting the app"
                : `Extracting ${progress.files} file${progress.files === 1 ? "" : "s"}`;
        case "consent":
            return "Recording your install choice";
        case "done":
            return "Installed";
        case "failed": {
            const stage = progress.failedStage ?? "download";
            const reason = progress.detail ?? "The install stopped.";
            return `${FAILED_LABEL[stage]} failed. ${reason}`;
        }
    }
}
/** The fraction of the download that is known, or null when it is not. */
export function installProgressFraction(progress) {
    if (progress.stage !== "download")
        return null;
    const total = progress.totalBytes;
    if (total === undefined || !Number.isFinite(total) || total <= 0)
        return null;
    const received = progress.receivedBytes ?? 0;
    if (!Number.isFinite(received) || received < 0)
        return 0;
    return Math.min(received / total, 1);
}
export function PackInstallProgress({ progress, label }) {
    const text = installProgressText(progress);
    const fraction = installProgressFraction(progress);
    const failed = progress.stage === "failed";
    const percent = fraction === null ? 0 : Math.round(fraction * 100);
    // Spans with block/flex classes, so the component is valid inside a card button
    // (Home's tile) as well as in the library's column and the first-run row.
    return (_jsxs("span", { className: "install-progress", "data-stage": progress.stage, children: [_jsx("span", { className: "install-progress-track", role: "progressbar", "aria-label": "Install progress", "aria-valuemin": 0, "aria-valuemax": 100, ...(fraction === null ? {} : { "aria-valuenow": percent }), "data-determinate": fraction === null ? "false" : "true", children: fraction === null ? (_jsx("span", { className: "install-progress-indeterminate" })) : (_jsx("span", { className: "install-progress-fill", style: { width: `${percent}%` } })) }), _jsxs("span", { className: "install-progress-text", role: failed ? "alert" : "status", "aria-live": failed ? "assertive" : "polite", "aria-atomic": "true", children: [label === undefined ? null : _jsxs("span", { className: "visually-hidden", children: [label, ": "] }), text] })] }));
}
//# sourceMappingURL=PackInstallProgress.js.map