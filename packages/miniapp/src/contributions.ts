import type {
  MiniappCommandContribution,
  MiniappProviderContribution,
} from "./contracts/commands.js";

export type {
  MiniappCommandContribution,
  MiniappProviderContribution,
} from "./contracts/commands.js";

/**
 * What a miniapp offers the superapp's chrome.
 *
 * A contribution is data. The superapp validates it, renders it in its own menu,
 * toolbar or palette, and sends the command id back to the miniapp when a person
 * invokes it. A miniapp never renders into superapp DOM.
 *
 * `providers` is the one block the Command Surface added (#224): each entry
 * names a kind, the miniapp-side entry the superapp invokes, and the scopes it serves.
 * A provider the manifest does not list is refused, not called.
 */
export interface MiniappMenuContribution {
  /** `app`, `file`, `edit`, `view`, `window`, `help`, or a miniapp-defined menu. */
  readonly menu: string;
  /** The command this item invokes. */
  readonly command: string;
  /** Overrides the command title in this menu. */
  readonly label?: string;
  /** Items in the same group are drawn together, in the superapp's order. */
  readonly group?: string;
  /** Reserved for a future `when` expression; the superapp ignores it today. */
  readonly when?: string;
}

export interface MiniappContributions {
  readonly commands?: readonly MiniappCommandContribution[];
  /** The command, search and scope providers this miniapp answers calls through. */
  readonly providers?: readonly MiniappProviderContribution[];
  readonly menus?: readonly MiniappMenuContribution[];
  /** File extensions the superapp may route to this miniapp, for example `.canvas`. */
  readonly fileExtensions?: readonly string[];
  /** `suite://<name>/…` superapps the superapp may route to this miniapp. */
  readonly deepLinks?: readonly string[];
}
