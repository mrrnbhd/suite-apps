import { Schema } from "effect";
import { parseWith, strictRecord, strictSchema } from "./parse.js";

/**
 * The Command Surface vocabulary (S5.2, S11.3, #224).
 *
 * One input has three modes — capture, command and search — and every mode is
 * answered by a superapp-owned surface over miniapp declarations. This module owns the
 * words both sides use: the manifest declaration a signed miniapp carries, the
 * request the superapp sends over the scoped command channel, and the reply a miniapp
 * may answer with.
 *
 * Nothing here is a document. The request is a command id, a scope and a record
 * of strings; the reply is display metadata plus a `suite://` link. A handler
 * never receives document bytes, a path or a file handle through this channel.
 */

/** The three provider kinds one `contributions.providers` entry may declare. */
export const COMMAND_PROVIDER_KINDS = ["commands", "search", "scopes"] as const;
export type CommandProviderKind = (typeof COMMAND_PROVIDER_KINDS)[number];

export function isCommandProviderKind(value: string): value is CommandProviderKind {
  return (COMMAND_PROVIDER_KINDS as readonly string[]).includes(value);
}

/** A command id is the miniapp-local dotted lower kebab-case shape commands already use. */
export const COMMAND_ID = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*$/u;
/** A scope id is `global`, `documents`, or a provider-defined lower kebab-case id. */
export const SCOPE_ID = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*$/u;
/** A provider entry is a miniapp-side method name, never a path. */
export const PROVIDER_ENTRY = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*$/u;

export function isCommandId(value: string): boolean {
  return value.length <= 96 && COMMAND_ID.test(value);
}

export function isScopeId(value: string): boolean {
  return value.length <= 64 && SCOPE_ID.test(value);
}

export function isProviderEntry(value: string): boolean {
  return value.length <= 96 && PROVIDER_ENTRY.test(value);
}

function boundedString(minimum: number, maximum: number) {
  return Schema.String.check(Schema.isMinLength(minimum), Schema.isMaxLength(maximum));
}

function check(predicate: (value: string) => boolean, message: string) {
  return Schema.makeFilter((value: string) => (predicate(value) ? undefined : message));
}

/**
 * One provider a miniapp contributes.
 *
 * The owner's call was one `contributions.providers` block rather than sibling
 * `search`, `scopes` and `capture` lists. Each entry names its kind, the
 * miniapp-side entry the superapp invokes, and the scopes it serves. A provider the
 * manifest does not list is refused, not called.
 */
export interface MiniappProviderContribution {
  readonly kind: CommandProviderKind;
  /** The miniapp-side entry or method the superapp calls. Never imported by the superapp. */
  readonly entry: string;
  /** The scope ids this provider serves. Omitted means every scope it is asked for. */
  readonly scopes?: readonly string[];
}

export const miniappProviderContributionSchema = strictSchema(
  Schema.Struct({
    kind: Schema.Literals(COMMAND_PROVIDER_KINDS),
    entry: Schema.String.check(check(isProviderEntry, "a miniapp-side entry name, not a path")),
    scopes: Schema.optional(
      Schema.Array(Schema.String.check(check(isScopeId, "a lower kebab-case scope id")))
        .check(Schema.isMinLength(1), Schema.isMaxLength(32))
        .check(
          Schema.makeFilter((items) =>
            new Set(items).size === items.length ? undefined : "duplicate scope",
          ),
        ),
    ),
  }),
);

/**
 * The command half of `contributions.commands`.
 *
 * `id` is stable miniapp-local. The superapp routes an invocation by it and never
 * guesses the meaning of a title. The rest is display and matching metadata.
 */
export interface MiniappCommandContribution {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  /** Lower-case strings the deterministic matcher uses; never replaces the title. */
  readonly keywords?: readonly string[];
  /** A miniapp-relative path listed in `files`; the superapp draws it in a bounded slot. */
  readonly icon?: string;
  /** `global`, `documents`, or a provider-defined scope id. */
  readonly scope?: string;
  /** The provider entry that answers this command. Omitted means the commands provider. */
  readonly provider?: string;
  readonly category?: string;
  /** Electron-style accelerator, for example `CmdOrCtrl+Shift+K`. */
  readonly keybinding?: string;
}

export const miniappCommandContributionSchema = strictSchema(
  Schema.Struct({
    id: Schema.String.check(check(isCommandId, "a dotted lower kebab-case command id")),
    title: boundedString(1, 80),
    subtitle: Schema.optional(boundedString(1, 120)),
    keywords: Schema.optional(
      Schema.Array(
        Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(40)).check(
          Schema.isPattern(/^[a-z0-9][a-z0-9 -]*$/u),
        ),
      )
        .check(Schema.isMaxLength(12))
        .check(
          Schema.makeFilter((items) =>
            new Set(items).size === items.length ? undefined : "duplicate keyword",
          ),
        ),
    ),
    icon: Schema.optional(boundedString(1, 512)),
    scope: Schema.optional(Schema.String.check(check(isScopeId, "a scope id"))),
    provider: Schema.optional(
      Schema.String.check(check(isProviderEntry, "a miniapp-side entry name, not a path")),
    ),
    category: Schema.optional(boundedString(1, 40)),
    keybinding: Schema.optional(boundedString(1, 80)),
  }),
);

/** What the superapp sends for one command invocation. */
export interface CommandInvocation {
  readonly commandId: string;
  readonly scope: string;
  readonly arguments: Readonly<Record<string, string>>;
}

/** What a miniapp answers with. `open` is parsed as a `suite://` link by the superapp. */
export interface CommandOutcome {
  readonly ok: boolean;
  readonly message: string;
  readonly open?: string;
}

/** One search result. The superapp opens it through `open`; it never indexes the content. */
export interface CommandSearchResult {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly open: string;
}

export interface CommandSearchRequest {
  readonly query: string;
  readonly scope: string;
  readonly limit?: number;
}

/** One scope a provider serves. */
export interface CommandScope {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
}

/** One display row a scope provider returns. Display metadata only, never a document. */
export interface CommandScopeItem {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly detail?: string;
  readonly done?: boolean;
}

/**
 * The scoped command-channel request.
 *
 * It is a discriminated union rather than a free-form method name, so a miniapp
 * cannot be asked to run something the contract does not name.
 */
export type CommandProviderRequest =
  | {
      readonly kind: "commands";
      readonly commandId: string;
      readonly scope: string;
      readonly arguments: Readonly<Record<string, string>>;
    }
  | {
      readonly kind: "search";
      readonly query: string;
      readonly scope: string;
      readonly limit?: number;
    }
  | { readonly kind: "scopes"; readonly call: "scopes" }
  | {
      readonly kind: "scopes";
      readonly call: "items";
      readonly scopeId: string;
      readonly limit?: number;
    }
  | {
      readonly kind: "scopes";
      readonly call: "capture";
      readonly scopeId: string;
      readonly values: Readonly<Record<string, string>>;
    }
  | {
      readonly kind: "scopes";
      readonly call: "open";
      readonly scopeId: string;
      readonly itemId?: string;
    };

/** The miniapp's answer to any provider request. Only the fields the kind uses are present. */
export interface CommandProviderResponse {
  readonly ok: boolean;
  readonly message?: string;
  /** A `suite://` link the superapp routes, never a path or document bytes. */
  readonly open?: string;
  readonly scopes?: readonly CommandScope[];
  readonly items?: readonly CommandScopeItem[];
  readonly results?: readonly CommandSearchResult[];
}

const displayText = (max: number) => boundedString(1, max);
const stringRecord = strictRecord(
  Schema.String.check(Schema.isMaxLength(64)),
  Schema.String.check(Schema.isMaxLength(2_000)),
).check(
  Schema.makeFilter((record) =>
    Object.keys(record).length <= 64 ? undefined : "at most 64 arguments",
  ),
);

const commandProviderRequestSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("commands"),
    commandId: Schema.String.check(check(isCommandId, "a command id")),
    scope: Schema.String.check(check(isScopeId, "a scope id")),
    arguments: stringRecord,
  }),
  Schema.Struct({
    kind: Schema.Literal("search"),
    query: Schema.String.check(Schema.isMaxLength(200)),
    scope: Schema.String.check(check(isScopeId, "a scope id")),
    limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
  }),
  Schema.Struct({ kind: Schema.Literal("scopes"), call: Schema.Literal("scopes") }),
  Schema.Struct({
    kind: Schema.Literal("scopes"),
    call: Schema.Literal("items"),
    scopeId: Schema.String.check(check(isScopeId, "a scope id")),
    limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
  }),
  Schema.Struct({
    kind: Schema.Literal("scopes"),
    call: Schema.Literal("capture"),
    scopeId: Schema.String.check(check(isScopeId, "a scope id")),
    values: stringRecord,
  }),
  Schema.Struct({
    kind: Schema.Literal("scopes"),
    call: Schema.Literal("open"),
    scopeId: Schema.String.check(check(isScopeId, "a scope id")),
    itemId: Schema.optional(Schema.String.check(Schema.isMaxLength(128))),
  }),
]);

const commandScopeSchema = Schema.Struct({
  id: Schema.String.check(check(isScopeId, "a scope id")),
  title: displayText(80),
  subtitle: Schema.optional(displayText(120)),
});

const commandScopeItemSchema = Schema.Struct({
  id: boundedString(1, 128),
  title: displayText(120),
  subtitle: Schema.optional(displayText(160)),
  detail: Schema.optional(displayText(200)),
  done: Schema.optional(Schema.Boolean),
});

const commandSearchResultSchema = Schema.Struct({
  id: boundedString(1, 128),
  title: displayText(120),
  subtitle: Schema.optional(displayText(160)),
  open: boundedString(1, 2_048),
});

const commandProviderResponseSchema = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.optional(displayText(300)),
  open: Schema.optional(boundedString(1, 2_048)),
  scopes: Schema.optional(Schema.Array(commandScopeSchema).check(Schema.isMaxLength(50))),
  items: Schema.optional(Schema.Array(commandScopeItemSchema).check(Schema.isMaxLength(50))),
  results: Schema.optional(Schema.Array(commandSearchResultSchema).check(Schema.isMaxLength(50))),
});

export type CommandParse<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

/** A parsed provider answer. */
export type CommandProviderParse = CommandParse<CommandProviderResponse>;
/** A parsed provider request. */
export type CommandProviderRequestParse = CommandParse<CommandProviderRequest>;

/** Refuse a provider request before it crosses the channel, not after a miniapp sees it. */
export function parseCommandProviderRequest(value: unknown): CommandProviderRequestParse {
  const parsed = parseWith(commandProviderRequestSchema, value);
  if (!parsed.ok) {
    return {
      ok: false,
      message: parsed.issues[0]?.message ?? "invalid provider request",
    };
  }
  return { ok: true, value: parsed.value as CommandProviderRequest };
}

/** Refuse a malformed provider answer rather than painting it. */
export function parseCommandProviderResponse(value: unknown): CommandProviderParse {
  const parsed = parseWith(commandProviderResponseSchema, value);
  if (!parsed.ok) {
    return {
      ok: false,
      message: parsed.issues[0]?.message ?? "invalid provider answer",
    };
  }
  return { ok: true, value: parsed.value as CommandProviderResponse };
}

/**
 * A deterministic key for one scope row cache. It never contains a document id,
 * a path or a document version: rows are display metadata with an age.
 */
export function scopeCacheKey(miniappId: string, scopeId: string): string {
  return `${miniappId}\u0000${scopeId}`;
}
