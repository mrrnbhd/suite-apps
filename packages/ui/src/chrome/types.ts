import type {
  CommandOutcome,
  CommandScope,
  CommandScopeItem,
  SuiteWidgetFieldType,
  SuiteWidgetSize,
} from "@suite/miniapp/contracts";

export type {
  MiniappInstallFailedStage,
  MiniappInstallProgress,
  MiniappInstallProgressUpdate,
  MiniappInstallStage,
} from "@suite/miniapp/contracts";

/**
 * The vocabulary the shared superapp surfaces draw.
 *
 * Every type is a view: the superapp owns the state, the document and the services, and maps
 * them into these shapes. Desk and Go can therefore mount the same surface from their own
 * data model without sharing a store, a route or an IPC bridge.
 */

/** What the chrome paints below the superapp bar. */
export type ChromeSurface = "launcher" | "miniapp" | "screen";

/** One open tab, as the surfaces need it. A miniapp tab is a miniapp; a screen tab is superapp chrome. */
export type ChromeTab =
  | {
      readonly kind: "miniapp";
      readonly id: string;
      readonly miniappId: string;
      readonly title: string;
    }
  | {
      readonly kind: "screen";
      readonly id: string;
      readonly screenId: string;
      readonly title: string;
    };

/** One Screen in the manager's list. `open` means a tab currently shows it. */
export interface ScreenSummary {
  readonly id: string;
  readonly name: string;
  readonly home: boolean;
  readonly open: boolean;
  readonly readable: boolean;
}

/** One field a widget declares. The superapp draws it; the app never supplies DOM. */
export interface ScreenWidgetField {
  readonly id: string;
  readonly label: string;
  readonly type: SuiteWidgetFieldType;
  readonly required: boolean;
}

/** One instance setting with its saved (or default) value resolved by the registry. */
export interface ScreenWidgetSetting {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

/** One widget on a Screen, or one child of a row. */
export interface ScreenWidget {
  readonly kind: "widget";
  readonly registryId: string;
  readonly size: SuiteWidgetSize;
  /** Grid cells on a wide window; absent for a child inside a row. */
  readonly x?: number;
  readonly y?: number;
  readonly w?: number;
  readonly h?: number;
  readonly source: "superapp" | "app" | "unknown";
  readonly title: string;
  readonly appId: string | null;
  readonly appName: string | null;
  /** A sentence for an unknown widget or a write path this superapp cannot serve yet. */
  readonly note: string | null;
  readonly fields: readonly ScreenWidgetField[];
  readonly settings: readonly ScreenWidgetSetting[];
  /** Instance settings the declared descriptor does not know. Kept on the Screen. */
  readonly unknownSettings: readonly string[];
  /** Settings that do not fit their declared field. */
  readonly issues: readonly string[];
}

/** One row child: a widget plus the share of the row it asks for. */
export interface ScreenRowItem {
  readonly weight: number;
  readonly widget: ScreenWidget;
}

/** A row or carousel the document placed. The superapp draws its children in order. */
export interface ScreenRow {
  readonly kind: "row";
  /** The document's stable `#row-` key. One row is one placement and one edit target. */
  readonly registryId: string;
  readonly size: SuiteWidgetSize;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly layout: "row" | "carousel";
  readonly mode: "wrap" | "scroll";
  readonly items: readonly ScreenRowItem[];
}

/** One placement in a Screen: a widget, or a row of widgets one level deep. */
export type ScreenEntry = ScreenWidget | ScreenRow;

/** One widget the edit surface offers to add. */
export interface ScreenChoice {
  readonly registryId: string;
  readonly title: string;
  readonly source: "superapp" | "app";
  readonly appId: string;
  readonly appName: string;
  readonly size: SuiteWidgetSize;
}

/** A Screen as the chrome draws it. `available` is false for a restored unknown screen. */
export interface ScreenDetail {
  readonly id: string;
  readonly name: string;
  readonly available: boolean;
  readonly narrow: boolean;
  readonly widgets: readonly ScreenEntry[];
  readonly choices: readonly ScreenChoice[];
  /** Flat widgets plus row children, against the Screen's placement ceiling. */
  readonly placements: number;
  readonly placementLimit: number;
}

/** The smallest miniapp shape the empty Home reads. */
export interface ScreenMiniapp {
  readonly id: string;
  readonly name: string;
}

/** Who signed a miniapp, as the chrome shows it. The fingerprint is the key's SHA-256. */
export interface MiniappPublisher {
  readonly id: string;
  readonly fingerprint: string;
}

/** One denied capability, with the sentence word the superapp uses for it. */
export interface MiniappDenial {
  readonly capability: string;
  readonly label: string;
}

/** What the superapp just did to a miniapp, in the shape the toast and Details both read. */
export interface MiniappInstallNotice {
  readonly kind: "install" | "update" | "reinstall";
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly opened: boolean;
  readonly kept: boolean;
  /**
   * Superapp time. A repeated shell push carries the same value, so the renderer can tell a
   * new install from a redraw of the old one.
   */
  readonly at: number;
}

/** One installed miniapp, ready for the library row. The superapp resolves its update. */
export interface MiniappRow {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string | null;
  readonly capabilities: readonly string[];
  readonly source: "development" | "installed";
  /** Null only for an unsigned development directory. */
  readonly publisher: MiniappPublisher | null;
  /** The highest trusted catalogue version newer than this one, or null. */
  readonly update: { readonly id: string; readonly version: string } | null;
  /** Older installed versions of the same id that can be removed one by one. */
  readonly olderVersions: readonly string[];
  /** Denied capability answers, shown on the card and re-askable there. */
  readonly denials: readonly MiniappDenial[];
}

/** One catalogue entry, ready for the library's install row. */
export interface CatalogueMiniappRow {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string | null;
  readonly trusted: boolean;
  readonly refusal: string | null;
  readonly publisher: MiniappPublisher | null;
  readonly capabilities: readonly string[];
  /** The miniapp's `platforms` intersected with what this superapp serves. */
  readonly platform: {
    readonly state: "available" | "unavailable" | "unknown";
    readonly reason: string | null;
  };
  /** Archive size, so the chrome can show it before an install. */
  readonly sizeBytes: number;
}

/** One command the Command Surface may show. */
export interface CommandRow {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly scope: string;
  readonly source: "superapp" | "miniapp";
  readonly miniappId: string | null;
  readonly miniappName: string;
}

/** A miniapp the surface can switch to. A superapp command has no app. */
export interface CommandAppRow {
  readonly id: string | null;
  readonly name: string;
  readonly scopes: readonly string[];
}

/** The listing one open, mode, app, scope and query produce. */
export interface CommandListingView {
  readonly commands: readonly CommandRow[];
  readonly apps: readonly CommandAppRow[];
  readonly recent: readonly string[];
  readonly notice: string | null;
}

/** One scope's rows, as a capture panel shows them. */
export interface CommandScopeView {
  readonly ok: boolean;
  readonly scopes?: readonly CommandScope[];
  readonly items: readonly CommandScopeItem[];
  /** Age of the cached rows in milliseconds, or null when they are live. */
  readonly ageMs: number | null;
  readonly stale: boolean;
  readonly placeholder: boolean;
  readonly message: string | null;
}

/** One search result. The superapp opens it through `open`; it never indexes the content. */
export interface CommandSearchHit {
  readonly miniappId: string;
  readonly miniappName: string;
  readonly id: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly open: string;
}

/** The open miniapps' search providers, as one result list. */
export interface CommandSearchView {
  readonly ok: boolean;
  readonly hits: readonly CommandSearchHit[];
  readonly message: string | null;
}

/** The three modes one input offers. */
export type CommandMode = "capture" | "command" | "search";

/** The stored appearance choice a settings surface sends back. */
export interface ThemeChoice {
  readonly preset: string;
  readonly mode: "system" | "light" | "dark";
  readonly density: string;
}

/** The theme the settings surface reads and deletes the resolved light/dark from. */
export interface ChromeTheme {
  readonly preset: string;
  readonly mode: "light" | "dark";
  readonly source: "system" | "light" | "dark";
  readonly density: string;
}

/** One palette the superapp offers. */
export interface ThemeChoiceRow {
  readonly id: string;
  readonly name: string;
}

/** What a command source may answer for one invoke: the outcome, and whether to clear the input. */
export interface CommandInvokeResult {
  readonly outcome: CommandOutcome | undefined;
  readonly clearQuery: boolean;
}
