import type { PackInstallNotice } from "./types.js";
/**
 * The host's install result, as a short toast.
 *
 * It is host chrome: one line, the app's mark, Details and Dismiss. The full record is
 * never repeated here — the publisher, key, pack id and capabilities stay in the app's
 * record. A failure is not a toast; the card keeps that alert.
 */
export interface PackToastProps {
    /** The installs in this batch, oldest first. Empty renders nothing. */
    readonly notices: readonly PackInstallNotice[];
    readonly onDetails: (notice: PackInstallNotice) => void;
    readonly onDismiss: () => void;
    /** Host chrome in a corner, or a toast inside the Settings dialog. */
    readonly placement?: "host" | "dialog";
}
export declare function PackToast({ notices, onDetails, onDismiss, placement, }: PackToastProps): import("react").JSX.Element | null;
//# sourceMappingURL=PackToast.d.ts.map