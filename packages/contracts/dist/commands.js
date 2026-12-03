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
export const COMMAND_PROVIDER_KINDS = ["commands", "search", "scopes"];
export function isCommandProviderKind(value) {
    return COMMAND_PROVIDER_KINDS.includes(value);
}
/** A command id is the pack-local dotted lower kebab-case shape commands already use. */
export const COMMAND_ID = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*$/u;
/** A scope id is `global`, `documents`, or a provider-defined lower kebab-case id. */
export const SCOPE_ID = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*$/u;
/** A provider entry is a pack-side method name, never a path. */
export const PROVIDER_ENTRY = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*$/u;
export function isCommandId(value) {
    return value.length <= 96 && COMMAND_ID.test(value);
}
export function isScopeId(value) {
    return value.length <= 64 && SCOPE_ID.test(value);
}
export function isProviderEntry(value) {
    return value.length <= 96 && PROVIDER_ENTRY.test(value);
}
export const packProviderContributionSchema = z
    .object({
    kind: z.enum(COMMAND_PROVIDER_KINDS),
    entry: z
        .string()
        .refine(isProviderEntry, "a pack-side entry name, not a path"),
    scopes: z
        .array(z.string().refine(isScopeId, "a lower kebab-case scope id"))
        .min(1)
        .max(32)
        .refine((items) => new Set(items).size === items.length, "duplicate scope")
        .optional(),
})
    .strict();
export const packCommandContributionSchema = z
    .object({
    id: z.string().refine(isCommandId, "a dotted lower kebab-case command id"),
    title: z.string().min(1).max(80),
    subtitle: z.string().min(1).max(120).optional(),
    keywords: z
        .array(z
        .string()
        .min(1)
        .max(40)
        .regex(/^[a-z0-9][a-z0-9 -]*$/u))
        .max(12)
        .refine((items) => new Set(items).size === items.length, "duplicate keyword")
        .optional(),
    icon: z.string().min(1).max(512).optional(),
    scope: z.string().refine(isScopeId, "a scope id").optional(),
    provider: z
        .string()
        .refine(isProviderEntry, "a pack-side entry name, not a path")
        .optional(),
    category: z.string().min(1).max(40).optional(),
    keybinding: z.string().min(1).max(80).optional(),
})
    .strict();
const displayText = (max) => z.string().min(1).max(max);
const stringRecord = z
    .record(z.string().max(64), z.string().max(2_000))
    .refine((record) => Object.keys(record).length <= 64, "at most 64 arguments");
const commandProviderRequestSchema = z.discriminatedUnion("kind", [
    z
        .object({
        kind: z.literal("commands"),
        commandId: z.string().refine(isCommandId, "a command id"),
        scope: z.string().refine(isScopeId, "a scope id"),
        arguments: stringRecord,
    })
        .strict(),
    z
        .object({
        kind: z.literal("search"),
        query: z.string().max(200),
        scope: z.string().refine(isScopeId, "a scope id"),
        limit: z.number().int().min(1).max(50).optional(),
    })
        .strict(),
    z.object({ kind: z.literal("scopes"), call: z.literal("scopes") }).strict(),
    z
        .object({
        kind: z.literal("scopes"),
        call: z.literal("items"),
        scopeId: z.string().refine(isScopeId, "a scope id"),
        limit: z.number().int().min(1).max(50).optional(),
    })
        .strict(),
    z
        .object({
        kind: z.literal("scopes"),
        call: z.literal("capture"),
        scopeId: z.string().refine(isScopeId, "a scope id"),
        values: stringRecord,
    })
        .strict(),
    z
        .object({
        kind: z.literal("scopes"),
        call: z.literal("open"),
        scopeId: z.string().refine(isScopeId, "a scope id"),
        itemId: z.string().max(128).optional(),
    })
        .strict(),
]);
const commandScopeSchema = z
    .object({
    id: z.string().refine(isScopeId, "a scope id"),
    title: displayText(80),
    subtitle: displayText(120).optional(),
})
    .strict();
const commandScopeItemSchema = z
    .object({
    id: z.string().min(1).max(128),
    title: displayText(120),
    subtitle: displayText(160).optional(),
    detail: displayText(200).optional(),
    done: z.boolean().optional(),
})
    .strict();
const commandSearchResultSchema = z
    .object({
    id: z.string().min(1).max(128),
    title: displayText(120),
    subtitle: displayText(160).optional(),
    open: z.string().min(1).max(2_048),
})
    .strict();
const commandProviderResponseSchema = z
    .object({
    ok: z.boolean(),
    message: displayText(300).optional(),
    open: z.string().min(1).max(2_048).optional(),
    scopes: z.array(commandScopeSchema).max(50).optional(),
    items: z.array(commandScopeItemSchema).max(50).optional(),
    results: z.array(commandSearchResultSchema).max(50).optional(),
})
    .strict();
/** Refuse a provider request before it crosses the channel, not after a pack sees it. */
export function parseCommandProviderRequest(value) {
    const parsed = commandProviderRequestSchema.safeParse(value);
    if (!parsed.success) {
        return {
            ok: false,
            message: parsed.error.issues[0]?.message ?? "invalid provider request",
        };
    }
    return { ok: true, value: parsed.data };
}
/** Refuse a malformed provider answer rather than painting it. */
export function parseCommandProviderResponse(value) {
    const parsed = commandProviderResponseSchema.safeParse(value);
    if (!parsed.success) {
        return {
            ok: false,
            message: parsed.error.issues[0]?.message ?? "invalid provider answer",
        };
    }
    return { ok: true, value: parsed.data };
}
/**
 * A deterministic key for one scope row cache. It never contains a document id,
 * a path or a document version: rows are display metadata with an age.
 */
export function scopeCacheKey(packId, scopeId) {
    return `${packId}\u0000${scopeId}`;
}
//# sourceMappingURL=commands.js.map