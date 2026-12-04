import type { Ref } from "react";
import { type PackAppView } from "./packView.js";
/**
 * The install record, drawn the same way wherever it opens.
 *
 * Settings keeps it beside the list, Home opens it from a card, and the toast's Details
 * selects the same app here. The host owns every action; this component owns only the
 * order of the facts a person needs before trusting an app: who signed it, what it is,
 * what it can reach, and what it will do next.
 */
export interface PackRecordProps {
    readonly app: PackAppView;
    readonly busy?: boolean;
    readonly onOpen?: (id: string) => void;
    readonly onInstall: (id: string, version: string) => Promise<unknown> | unknown;
    readonly onUninstall: (id: string, version: string) => void;
    readonly onReaskConsent: (packId: string, capability: string) => void;
    /** The host's own words for a refused app's disabled action. */
    readonly refusalLabel?: string;
    /** Present only when the record is a dialog or a sheet. The list keeps it open. */
    readonly onClose?: () => void;
    readonly headingRef?: Ref<HTMLHeadingElement>;
    readonly "data-testid"?: string;
}
export declare function PackRecord({ app, busy, onOpen, onInstall, onUninstall, onReaskConsent, refusalLabel, onClose, headingRef, "data-testid": testId, }: PackRecordProps): import("react").JSX.Element;
//# sourceMappingURL=PackRecord.d.ts.map