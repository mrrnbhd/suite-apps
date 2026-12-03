import { z } from "zod";
/**
 * The Command Surface vocabulary (S5.2, S11.3, #224).
 *
 * One input has three modes — capture, command and search — and every mode is
 * answered by a host-owned surface over pack declarations. This module owns the
 * words both sides use: the manifest declaration a signed pack carries, the
 * request the host sends over the scoped command channel, and the reply a pack
 * may answer with.
 *
 * Nothing here is a document. The request is a command id, a scope and a record
 * of strings; the reply is display metadata plus a `suite://` link. A handler
 * never receives document bytes, a path or a file handle through this channel.
 */
/** The three provider kinds one `contributions.providers` entry may declare. */
export declare const COMMAND_PROVIDER_KINDS: readonly ["commands", "search", "scopes"];
export type CommandProviderKind = (typeof COMMAND_PROVIDER_KINDS)[number];
export declare function isCommandProviderKind(value: string): value is CommandProviderKind;
/** A command id is the pack-local dotted lower kebab-case shape commands already use. */
export declare const COMMAND_ID: RegExp;
/** A scope id is `global`, `documents`, or a provider-defined lower kebab-case id. */
export declare const SCOPE_ID: RegExp;
/** A provider entry is a pack-side method name, never a path. */
export declare const PROVIDER_ENTRY: RegExp;
export declare function isCommandId(value: string): boolean;
export declare function isScopeId(value: string): boolean;
export declare function isProviderEntry(value: string): boolean;
/**
 * One provider a pack contributes.
 *
 * The owner's call was one `contributions.providers` block rather than sibling
 * `search`, `scopes` and `capture` lists. Each entry names its kind, the
 * pack-side entry the host invokes, and the scopes it serves. A provider the
 * manifest does not list is refused, not called.
 */
export interface PackProviderContribution {
    readonly kind: CommandProviderKind;
    /** The pack-side entry or method the host calls. Never imported by the host. */
    readonly entry: string;
    /** The scope ids this provider serves. Omitted means every scope it is asked for. */
    readonly scopes?: readonly string[];
}
export declare const packProviderContributionSchema: z.ZodObject<{
    kind: z.ZodEnum<{
        search: "search";
        commands: "commands";
        scopes: "scopes";
    }>;
    entry: z.ZodString;
    scopes: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strict>;
/**
 * The command half of `contributions.commands`.
 *
 * `id` is stable pack-local. The host routes an invocation by it and never
 * guesses the meaning of a title. The rest is display and matching metadata.
 */
export interface PackCommandContribution {
    readonly id: string;
    readonly title: string;
    readonly subtitle?: string;
    /** Lower-case strings the deterministic matcher uses; never replaces the title. */
    readonly keywords?: readonly string[];
    /** A pack-relative path listed in `files`; the host draws it in a bounded slot. */
    readonly icon?: string;
    /** `global`, `documents`, or a provider-defined scope id. */
    readonly scope?: string;
    /** The provider entry that answers this command. Omitted means the commands provider. */
    readonly provider?: string;
    readonly category?: string;
    /** Electron-style accelerator, for example `CmdOrCtrl+Shift+K`. */
    readonly keybinding?: string;
}
export declare const packCommandContributionSchema: z.ZodObject<{
    id: z.ZodString;
    title: z.ZodString;
    subtitle: z.ZodOptional<z.ZodString>;
    keywords: z.ZodOptional<z.ZodArray<z.ZodString>>;
    icon: z.ZodOptional<z.ZodString>;
    scope: z.ZodOptional<z.ZodString>;
    provider: z.ZodOptional<z.ZodString>;
    category: z.ZodOptional<z.ZodString>;
    keybinding: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
/** What the host sends for one command invocation. */
export interface CommandInvocation {
    readonly commandId: string;
    readonly scope: string;
    readonly arguments: Readonly<Record<string, string>>;
}
/** What a pack answers with. `open` is parsed as a `suite://` link by the host. */
export interface CommandOutcome {
    readonly ok: boolean;
    readonly message: string;
    readonly open?: string;
}
/** One search result. The host opens it through `open`; it never indexes the content. */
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
 * It is a discriminated union rather than a free-form method name, so a pack
 * cannot be asked to run something the contract does not name.
 */
export type CommandProviderRequest = {
    readonly kind: "commands";
    readonly commandId: string;
    readonly scope: string;
    readonly arguments: Readonly<Record<string, string>>;
} | {
    readonly kind: "search";
    readonly query: string;
    readonly scope: string;
    readonly limit?: number;
} | {
    readonly kind: "scopes";
    readonly call: "scopes";
} | {
    readonly kind: "scopes";
    readonly call: "items";
    readonly scopeId: string;
    readonly limit?: number;
} | {
    readonly kind: "scopes";
    readonly call: "capture";
    readonly scopeId: string;
    readonly values: Readonly<Record<string, string>>;
} | {
    readonly kind: "scopes";
    readonly call: "open";
    readonly scopeId: string;
    readonly itemId?: string;
};
/** The pack's answer to any provider request. Only the fields the kind uses are present. */
export interface CommandProviderResponse {
    readonly ok: boolean;
    readonly message?: string;
    /** A `suite://` link the host routes, never a path or document bytes. */
    readonly open?: string;
    readonly scopes?: readonly CommandScope[];
    readonly items?: readonly CommandScopeItem[];
    readonly results?: readonly CommandSearchResult[];
}
export type CommandParse<T> = {
    readonly ok: true;
    readonly value: T;
} | {
    readonly ok: false;
    readonly message: string;
};
/** A parsed provider answer. */
export type CommandProviderParse = CommandParse<CommandProviderResponse>;
/** A parsed provider request. */
export type CommandProviderRequestParse = CommandParse<CommandProviderRequest>;
/** Refuse a provider request before it crosses the channel, not after a pack sees it. */
export declare function parseCommandProviderRequest(value: unknown): CommandProviderRequestParse;
/** Refuse a malformed provider answer rather than painting it. */
export declare function parseCommandProviderResponse(value: unknown): CommandProviderParse;
/**
 * A deterministic key for one scope row cache. It never contains a document id,
 * a path or a document version: rows are display metadata with an age.
 */
export declare function scopeCacheKey(packId: string, scopeId: string): string;
//# sourceMappingURL=commands.d.ts.map