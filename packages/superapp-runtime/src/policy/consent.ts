import { MINIAPP_CAPABILITIES, type MiniappCapability } from "@suite/miniapp/capabilities";
import { describeError } from "@suite/miniapp-runtime";
import { Effect, Option, Result, Schema, Semaphore } from "effect";

/**
 * The consent policy both superapps share (S4.2, S4.3).
 *
 * One record, keyed by `(publisher, miniapp, version, capability)`, recording the
 * tier, the reason shown, the grant or denial and when. An update that adds a
 * capability has no answer and pauses on a fresh question; a removed capability
 * stops being read at all.
 *
 * A refusal is an entry, not a missing row: `denied` survives a restart and is
 * shown on the miniapp's card. Only the person clears it, by asking again; a miniapp
 * cannot prompt itself a second time. A token's expiry is derived from
 * `answeredAt`, never stored as a mutable clock.
 *
 * This module holds the rules and nothing a superapp owns. Storage, the clock, the
 * log sink and the sentences a person reads arrive as ports, so Suite Desk's
 * JSON file and Suite Go's key-value store run the same record. There is no
 * `fs`, `node:*`, Electron, Capacitor, DOM or network here.
 *
 * The stored record is decoded with `Schema` once, on open. Each public method is
 * an Effect with a tagged error, and the method the superapps call is the promise
 * edge over it, because the ports they implement are `Promise`-shaped.
 */

export const CONSENT_VERSION = 1;

/**
 * A token grant lasts thirty days. Long enough that a person is not asked every
 * morning, short enough that a notification grant is not forever; the spec calls
 * the tier "short-lived" and leaves the number to the superapp.
 */
export const TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

const MAX_INSTANT = 8_640_000_000_000_000;

/** The four strengths a capability can be asked at (S4.2). */
export type ConsentTier = "install" | "first-use" | "every-use" | "token";

/**
 * The tier each capability the superapps serve is asked at (S4.2, S4.6).
 *
 * - `install` — `documents`, `files`, `network`, `identity.miniapp`. The install
 *   confirmation shows the publisher, miniapp, version and required capability list
 *   (S2.5); those are recorded as the standing bridge the person installed, and
 *   asking again on every document read would train someone to click yes. An
 *   install-tier capability that is not in that recorded list (an optional
 *   `relay` or `commands`, or a miniapp installed before the record existed) has
 *   no answer; its first use asks once and records the answer.
 * - `first-use` — `recents`. Reading the superapp's recent list is one decision per
 *   miniapp version. A denial is remembered, not repeated.
 * - `token` — `notifications`. A reminder is delivered while the miniapp is closed,
 *   so the grant has to outlive the tab; a bounded token is re-asked when it
 *   expires rather than standing forever.
 *
 * The media capabilities are `every-use` per the spec table, but neither superapp
 * serves them today (S4.1 refuses a miniapp that requires one), so no request
 * reaches the tier. It is implemented and tested so serving one later needs no
 * new dialog and no second record.
 */
export const CAPABILITY_TIERS: Readonly<Record<string, ConsentTier>> = {
  documents: "install",
  storage: "install",
  files: "install",
  recents: "first-use",
  notifications: "token",
  network: "install",
  relay: "install",
  commands: "install",
  "identity.miniapp": "install",
  sync: "first-use",
  "widget.code": "install",
  "media.map": "first-use",
  "media.camera": "every-use",
  "media.model3d": "first-use",
  "media.ar": "every-use",
  "media.vision": "every-use",
};

/** The tier a capability is asked at. An unknown capability defaults to the weakest ask. */
export function consentTierFor(capability: string): ConsentTier {
  return CAPABILITY_TIERS[capability] ?? "first-use";
}

/** What a capability's grant reads as when it is not granted. */
export type ConsentState = "granted" | "denied" | "expired" | "unanswered";

/**
 * One question. `reason` is the miniapp's stated reason — the superapp sentence shown
 * for that capability, recorded verbatim so the record says what the person saw.
 */
export interface ConsentRequest {
  readonly publisherId: string;
  readonly miniappId: string;
  readonly version: string;
  readonly capability: MiniappCapability;
  readonly reason: string;
}

/** The identity of a miniapp, without a capability. */
export interface ConsentMiniapp {
  readonly publisherId: string;
  readonly miniappId: string;
}

/** The identity of one installed version. */
export interface ConsentMiniappVersion extends ConsentMiniapp {
  readonly version: string;
}

/** Where an entry came from. `recents-v1` is a migrated ad-hoc answer. */
export type ConsentSource = "asked" | "install" | "recents-v1";

/** One recorded answer, as the record stores it. */
export interface ConsentEntry extends ConsentMiniappVersion {
  readonly capability: MiniappCapability;
  readonly tier: ConsentTier;
  /** What the person was shown. */
  readonly reason: string;
  readonly answer: "granted" | "denied";
  readonly shownAt: number;
  readonly answeredAt: number;
  /** Token grants expire; every other tier keeps `null`. */
  readonly expiresAt: number | null;
  readonly source: ConsentSource;
}

/**
 * What the superapp migrated, and what it refused to guess.
 *
 * The notification answer was one superapp-wide permission with no miniapp identity, so
 * it cannot become a per-miniapp entry honestly. It is marked here and re-asked at
 * the miniapp's next use; the old shape is not copied onto a miniapp.
 */
export interface ConsentMigrations {
  readonly recents: boolean;
  readonly notifications: boolean;
}

export interface ConsentData {
  readonly version: typeof CONSENT_VERSION;
  readonly migrations: ConsentMigrations;
  readonly entries: readonly ConsentEntry[];
}

/** What the superapp's chrome shows for one miniapp's card. */
export interface ConsentView {
  readonly capability: MiniappCapability;
  readonly tier: ConsentTier;
  readonly answer: "granted" | "denied" | "expired";
  readonly reason: string;
  readonly answeredAt: number;
}

/** One answer from the old `recents.json` (version 1). */
export interface LegacyRecentsPermission {
  readonly containerId: string;
  readonly publisherId: string;
  readonly miniappId: string;
  readonly state: "granted" | "denied";
  readonly askedAt: number;
}

/** The old `reminders.json` answer. It had no miniapp, publisher or version. */
export interface LegacyNotificationPermission {
  readonly state: "granted" | "denied";
  readonly askedAt: number;
}

export interface LegacyConsentInput {
  readonly recents: readonly LegacyRecentsPermission[];
  readonly notifications: LegacyNotificationPermission | null;
  /** The versions the loader serves now, one per miniapp id. */
  readonly installed: readonly ConsentMiniappVersion[];
}

export interface LegacyConsentResult {
  readonly recentsMapped: number;
  /** Old recents answers with no installed version to attach to; re-asked on next use. */
  readonly recentsReasked: number;
  readonly notifications: "reasked" | "none";
}

/**
 * The miniapp asked again, and the person is not being asked; the sentence is theirs to read.
 *
 * A tagged error, so `catchTag("ConsentDeniedError")` and the hosts'
 * `instanceof` both see the same value; `capability` is what a caller branches on.
 */
export class ConsentDeniedError extends Schema.TaggedError<ConsentDeniedError>()(
  "ConsentDeniedError",
  {
    capability: Schema.Literals(MINIAPP_CAPABILITIES),
    message: Schema.String,
  },
) {
  constructor(capability: MiniappCapability, sentence: string) {
    super({ capability, message: sentence });
  }
}

/**
 * The policy refusing to open or write a record.
 *
 * `invalid-record` is a stored value that is not this shape (the caller
 * quarantines it); `invalid-token-lifetime` is a superapp passing a lifetime the
 * policy cannot honour; `invalid-time` is a clock returning a non-instant.
 */
export class ConsentRecordError extends Schema.TaggedError<ConsentRecordError>()(
  "ConsentRecordError",
  {
    code: Schema.Literals([
      "invalid-record",
      "invalid-token-lifetime",
      "invalid-time",
      "ask-failed",
    ]),
    message: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  constructor(
    code: "invalid-record" | "invalid-token-lifetime" | "invalid-time" | "ask-failed",
    message: string,
    cause?: unknown,
  ) {
    super({ code, message, ...(cause === undefined ? {} : { cause }) });
  }
}

/**
 * The superapp's store for the record.
 *
 * `read` resolves `null` only when the superapp holds no record at all, and rejects
 * when one exists but cannot be read. The superapp owns the file or key: the desktop
 * keeps a JSON file beside its publisher trust store, Go keeps a value in the
 * shell's key-value store.
 */
export interface ConsentStorage {
  read(): Promise<string | null>;
  write(contents: string): Promise<void>;
  /** Move a malformed record aside; losing answers costs a question, not a document. */
  quarantine(): Promise<void>;
}

/** The superapp's clock. The policy never reads `Date.now` itself. */
export interface ConsentClock {
  now(): number;
}

/**
 * The superapp's log sink. The policy supplies the message; each superapp prefixes its
 * own name and decides where a warning goes.
 */
export interface ConsentLog {
  warn(message: string, detail: unknown): void;
}

/**
 * The sentences a person reads.
 *
 * They stay per superapp: a reason is recorded verbatim and a refusal is shown to a
 * miniapp, so the copy is the superapp's, not the policy's. `denialFallback` answers a
 * capability the table has no entry for.
 */
export interface ConsentCopy {
  readonly reasons: Readonly<Partial<Record<MiniappCapability, string>>>;
  readonly denials: Readonly<Partial<Record<MiniappCapability, string>>>;
  readonly denialFallback: (capability: MiniappCapability) => string;
}

/** Everything the policy cannot own; each superapp supplies its own adapters. */
export interface ConsentPorts {
  readonly storage: ConsentStorage;
  readonly clock: ConsentClock;
  readonly log: ConsentLog;
  readonly copy: ConsentCopy;
}

export interface ConsentRecordOptions extends ConsentPorts {
  readonly tokenLifetime?: number;
}

/** A whole number instant the record may hold: positive, integral, and a real time. */
const instantSchema = Schema.Int.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(MAX_INSTANT),
);

/** One recorded answer, as the schema the store must match to be believed. */
export const consentEntrySchema = Schema.Struct({
  publisherId: Schema.NonEmptyString,
  miniappId: Schema.NonEmptyString,
  version: Schema.NonEmptyString,
  capability: Schema.Literals(MINIAPP_CAPABILITIES),
  tier: Schema.Literals(["install", "first-use", "every-use", "token"]),
  reason: Schema.String,
  answer: Schema.Literals(["granted", "denied"]),
  shownAt: instantSchema,
  answeredAt: instantSchema,
  expiresAt: Schema.NullOr(instantSchema),
  source: Schema.Literals(["asked", "install", "recents-v1"]),
});

/**
 * The two migration flags, each a boolean when it is present.
 *
 * Typing them is what makes `{"migrations":"nope"}` a refusal rather than a
 * record that silently reports "never migrated". The pre-sweep parser coerced a
 * non-object to `{}`, so a corrupt field quietly re-ran the legacy migration; a
 * stored record is not a place to guess.
 */
const storedMigrationsSchema = Schema.Struct({
  recents: Schema.optional(Schema.Boolean),
  notifications: Schema.optional(Schema.Boolean),
});

/**
 * The record's outer shape: a version this build writes, a migration flag pair and
 * an entry list it may not trust yet.
 *
 * The outer shape is what makes a corrupt record a quarantine instead of an empty
 * answer list. Widening any field here to `Unknown` would let a denial be silently
 * forgotten, so every field is typed even when its contents are not trusted.
 */
const storedRecordSchema = Schema.Struct({
  version: Schema.Literal(CONSENT_VERSION),
  migrations: Schema.optional(storedMigrationsSchema),
  entries: Schema.Array(Schema.Unknown),
});

function emptyData(): ConsentData {
  return {
    version: CONSENT_VERSION,
    migrations: { recents: false, notifications: false },
    entries: [],
  };
}

/** Whether `value` holds a control character, checked by code point so no regex is needed. */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function isContainerId(value: string): boolean {
  return value.length > 0 && value.length <= 64 && !hasControlCharacter(value);
}

function isInstant(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_INSTANT;
}

function keyFor(entry: ConsentMiniappVersion & { readonly capability: MiniappCapability }): string {
  return [entry.publisherId, entry.miniappId, entry.version, entry.capability].join("\u0000");
}

/**
 * The stored text as a record, or a refusal.
 *
 * The outer shape is strict — a different version or a missing entry list is not
 * this build's record — while a single entry that does not decode is dropped, which
 * is what the hand-written parser did. Dropping one answer costs a question;
 * refusing the whole record would cost every answer.
 */
export function parseConsentRecord(text: string): Effect.Effect<ConsentData, ConsentRecordError> {
  return Effect.gen(function* (): Effect.gen.Return<ConsentData, ConsentRecordError> {
    const value = yield* Effect.try({
      try: (): unknown => JSON.parse(text),
      catch: (cause) =>
        new ConsentRecordError("invalid-record", "the consent record is not JSON", cause),
    });
    const stored = yield* Schema.decodeUnknownEffect(storedRecordSchema)(value).pipe(
      Effect.mapError(
        (cause) =>
          new ConsentRecordError("invalid-record", "the consent record is not this shape", cause),
      ),
    );

    const entries: ConsentEntry[] = [];
    const seen = new Set<string>();
    for (const candidate of stored.entries) {
      const entry = Schema.decodeUnknownOption(consentEntrySchema)(candidate);
      if (Option.isNone(entry)) continue;
      const key = keyFor(entry.value);
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push(entry.value);
    }

    return {
      version: CONSENT_VERSION,
      migrations: {
        recents: stored.migrations?.recents === true,
        notifications: stored.migrations?.notifications === true,
      },
      entries,
    };
  });
}

/**
 * The consent record, with a serialised writer.
 *
 * A malformed record is not a reason to boot into a half state: the superapp's
 * storage is asked to move it aside and the superapp starts with no answers, so
 * every capability is asked again. Losing answers costs a question, not a
 * document.
 */
export class ConsentRecord {
  readonly #ports: ConsentPorts;
  readonly #tokenLifetime: number;
  #data: ConsentData;
  /** One writer at a time: see `#persistEffect`. */
  readonly #writing = Semaphore.makeUnsafe(1);

  private constructor(ports: ConsentPorts, data: ConsentData, tokenLifetime: number) {
    this.#ports = ports;
    this.#data = data;
    this.#tokenLifetime = tokenLifetime;
  }

  static openEffect(
    options: ConsentRecordOptions,
  ): Effect.Effect<ConsentRecord, ConsentRecordError> {
    return Effect.gen(function* (): Effect.gen.Return<ConsentRecord, ConsentRecordError> {
      // Three outcomes, and they are not interchangeable. No record at all is a first
      // run: nothing to quarantine, nothing to warn about. A record that exists and
      // cannot be read or decoded is quarantined and reported, because replacing it
      // silently would lose every answer in it — that is the one thing the record
      // exists to protect. An unreadable store is not an absent one.
      const read = yield* Effect.tryPromise({
        try: () => options.storage.read(),
        catch: (cause) => cause,
      }).pipe(Effect.result);

      let parsed: ConsentData | null = null;
      if (Result.isSuccess(read)) {
        const text = read.success;
        if (text !== null) {
          const decoded = yield* parseConsentRecord(text).pipe(Effect.result);
          if (Result.isSuccess(decoded)) {
            parsed = decoded.success;
          } else {
            yield* ConsentRecord.#quarantine(options, "decode", decoded.failure);
          }
        }
      } else {
        yield* ConsentRecord.#quarantine(options, "read", read.failure);
      }

      const lifetime = options.tokenLifetime ?? TOKEN_LIFETIME_MS;
      if (!Number.isInteger(lifetime) || lifetime <= 0) {
        return yield* new ConsentRecordError("invalid-token-lifetime", "invalid token lifetime");
      }

      const ports: ConsentPorts = {
        storage: options.storage,
        clock: options.clock,
        log: options.log,
        copy: options.copy,
      };
      return new ConsentRecord(ports, parsed ?? emptyData(), lifetime);
    });
  }

  /**
   * Move an unreadable record aside and say so.
   *
   * The quarantine itself is best effort — a store that cannot read may also be
   * unable to rename — but the warning is not: the caller must be able to tell
   * that answers were lost rather than never given. The warning carries the cause's
   * `describeError` sentence, so a support report says *why* the record was refused
   * (`Expected array at ["entries"]`, `EACCES: permission denied`) rather than only
   * that something went wrong.
   */
  static #quarantine(options: ConsentRecordOptions, kind: "read" | "decode", cause: unknown) {
    const reason =
      kind === "read"
        ? "the consent record could not be read"
        : "the consent record could not be decoded";
    return Effect.tryPromise({
      try: () => options.storage.quarantine(),
      catch: (error) => error,
    }).pipe(
      Effect.ignore,
      Effect.flatMap(() =>
        Effect.sync(() => {
          options.log.warn(
            `${reason} (${underlyingCause(cause)}); every capability is re-asked`,
            cause,
          );
        }),
      ),
    );
  }

  static open(options: ConsentRecordOptions): Promise<ConsentRecord> {
    return Effect.runPromise(ConsentRecord.openEffect(options));
  }

  /**
   * What this record holds. Only the superapp calls this; a miniapp-facing read is
   * `answersFor` below, scoped to one miniapp.
   */
  entries(): readonly ConsentEntry[] {
    return this.#data.entries;
  }

  /** The entry for this exact version and capability, or null. */
  entryFor(request: ConsentRequest): ConsentEntry | null {
    const key = keyFor(request);
    return this.#data.entries.find((entry) => keyFor(entry) === key) ?? null;
  }

  /**
   * A miniapp's own answers, across the versions it has on disk.
   *
   * The publisher is part of the scope, so a reused miniapp id from a different
   * publisher sees none of the previous owner's grants (S2.2). There is no
   * method here that returns another miniapp's entries.
   */
  answersFor(miniapp: ConsentMiniapp): readonly ConsentEntry[] {
    return this.#data.entries.filter(
      (entry) => entry.publisherId === miniapp.publisherId && entry.miniappId === miniapp.miniappId,
    );
  }

  /** The current answer for one version and capability. */
  state(request: ConsentRequest): ConsentState {
    const entry = this.entryFor(request);
    if (entry === null) return "unanswered";
    if (entry.answer === "denied") return "denied";
    if (
      entry.tier === "token" &&
      entry.expiresAt !== null &&
      this.#ports.clock.now() >= entry.expiresAt
    ) {
      return "expired";
    }
    return "granted";
  }

  /** What the superapp's chrome shows for one installed version. */
  viewsFor(miniapp: ConsentMiniappVersion): readonly ConsentView[] {
    return this.#data.entries
      .filter(
        (entry) =>
          entry.publisherId === miniapp.publisherId &&
          entry.miniappId === miniapp.miniappId &&
          entry.version === miniapp.version,
      )
      .map((entry) => ({
        capability: entry.capability,
        tier: entry.tier,
        answer:
          entry.answer === "denied"
            ? "denied"
            : this.state({ ...miniapp, capability: entry.capability, reason: entry.reason }) ===
                "expired"
              ? "expired"
              : "granted",
        reason: entry.reason,
        answeredAt: entry.answeredAt,
      }));
  }

  /**
   * Ask at the tier's rule and record the answer.
   *
   * `ask` is only called when the tier says a person must answer: no entry for
   * `install`, `first-use` or `token` (including an install-tier capability that
   * was not in the required list recorded at install), an expired token, or
   * every single `every-use` call. A remembered denial is returned without
   * calling `ask`, which is what stops a miniapp from nagging.
   */
  ensureEffect(
    request: ConsentRequest,
    ask: () => Promise<boolean>,
  ): Effect.Effect<boolean, ConsentRecordError> {
    const tier = consentTierFor(request.capability);

    if (tier === "install") {
      // A required capability was recorded at install and is never asked
      // again. An unrecorded one (optional, or older than the record) is a
      // real first use: ask once and keep the answer.
      const state = this.state(request);
      if (state === "granted" || state === "denied") return Effect.succeed(state === "granted");
      return this.#ask(request, tier, ask);
    }

    if (tier === "every-use") return this.#ask(request, tier, ask);

    const state = this.state(request);
    if (state === "granted" || state === "denied") return Effect.succeed(state === "granted");
    return this.#ask(request, tier, ask);
  }

  ensure(request: ConsentRequest, ask: () => Promise<boolean>): Promise<boolean> {
    return Effect.runPromise(this.ensureEffect(request, ask));
  }

  /**
   * Ask a capability through the record, and fail with the refusal sentence
   * rather than a bare `false` when the person declined.
   */
  requireEffect(
    request: ConsentRequest,
    ask: () => Promise<boolean>,
  ): Effect.Effect<void, ConsentDeniedError | ConsentRecordError> {
    return this.ensureEffect(request, ask).pipe(
      Effect.flatMap((granted) => {
        if (granted) return Effect.void;
        const { copy } = this.#ports;
        return Effect.fail(
          new ConsentDeniedError(
            request.capability,
            copy.denials[request.capability] ?? copy.denialFallback(request.capability),
          ),
        );
      }),
    );
  }

  require(request: ConsentRequest, ask: () => Promise<boolean>): Promise<void> {
    return Effect.runPromise(this.requireEffect(request, ask));
  }

  /**
   * Record the install-time answer.
   *
   * The caller passes the capabilities the install confirmation showed — the
   * manifest's required list. Only the `install` tier is written here; a
   * first-use or token capability stays unanswered until it is used, and an
   * optional install-tier capability is deliberately absent so its first use
   * asks.
   */
  recordInstallEffect(input: {
    readonly miniapp: ConsentMiniappVersion;
    readonly capabilities: readonly MiniappCapability[];
    readonly at?: number;
  }): Effect.Effect<void, ConsentRecordError> {
    return Effect.gen({ self: this }, function* (this: ConsentRecord): Effect.gen.Return<
      void,
      ConsentRecordError
    > {
      const at = input.at ?? this.#ports.clock.now();
      if (!isInstant(at)) {
        return yield* new ConsentRecordError("invalid-time", "invalid consent time");
      }
      const entries = [...this.#data.entries];
      let changed = false;

      for (const capability of input.capabilities) {
        if (consentTierFor(capability) !== "install") continue;
        const reason = this.#ports.copy.reasons[capability] ?? capability;
        const entry: ConsentEntry = {
          publisherId: input.miniapp.publisherId,
          miniappId: input.miniapp.miniappId,
          version: input.miniapp.version,
          capability,
          tier: "install",
          reason,
          answer: "granted",
          shownAt: at,
          answeredAt: at,
          expiresAt: null,
          source: "install",
        };
        replaceEntry(entries, entry);
        changed = true;
      }

      if (!changed) return;
      this.#data = { ...this.#data, entries };
      yield* this.#persistEffect();
    });
  }

  recordInstall(input: {
    readonly miniapp: ConsentMiniappVersion;
    readonly capabilities: readonly MiniappCapability[];
    readonly at?: number;
  }): Promise<void> {
    return Effect.runPromise(this.recordInstallEffect(input));
  }

  /** Forget one answer, so the next `ensure` asks again. The person's deliberate re-ask. */
  forgetEffect(request: ConsentRequest): Effect.Effect<void, ConsentRecordError> {
    return Effect.gen({ self: this }, function* (this: ConsentRecord): Effect.gen.Return<
      void,
      ConsentRecordError
    > {
      const key = keyFor(request);
      const entries = this.#data.entries.filter((entry) => keyFor(entry) !== key);
      if (entries.length === this.#data.entries.length) return;
      this.#data = { ...this.#data, entries };
      yield* this.#persistEffect();
    });
  }

  forget(request: ConsentRequest): Promise<void> {
    return Effect.runPromise(this.forgetEffect(request));
  }

  /** Clear every grant and refusal for a miniapp id. A removed miniapp leaves no consent behind. */
  clearForMiniappEffect(miniappId: string): Effect.Effect<void, ConsentRecordError> {
    return Effect.gen({ self: this }, function* (this: ConsentRecord): Effect.gen.Return<
      void,
      ConsentRecordError
    > {
      const entries = this.#data.entries.filter((entry) => entry.miniappId !== miniappId);
      if (entries.length === this.#data.entries.length) return;
      this.#data = { ...this.#data, entries };
      yield* this.#persistEffect();
    });
  }

  clearForMiniapp(miniappId: string): Promise<void> {
    return Effect.runPromise(this.clearForMiniappEffect(miniappId));
  }

  /**
   * Move the two ad-hoc answers into this record, once.
   *
   * A recents answer carries `(container, publisher, miniapp)` but no version; it is
   * attached to the version the loader serves for that publisher and miniapp today,
   * and the entry keeps `source: "recents-v1"`. A miniapp with no installed version
   * has nothing to attach the answer to, so it is counted as re-asked rather than
   * invented.
   *
   * The reminder answer is one superapp-wide permission with no miniapp at all. It
   * cannot become a per-miniapp grant without silently re-granting to every miniapp,
   * so nothing is copied: the notification capability is re-asked at the next
   * miniapp that uses it, and the record says the migration was unmappable.
   */
  migrateLegacyEffect(
    input: LegacyConsentInput,
  ): Effect.Effect<LegacyConsentResult, ConsentRecordError> {
    return Effect.gen({ self: this }, function* (this: ConsentRecord): Effect.gen.Return<
      LegacyConsentResult,
      ConsentRecordError
    > {
      let recentsMapped = 0;
      let recentsReasked = 0;
      const entries = [...this.#data.entries];
      const recentsDone = this.#data.migrations.recents;
      const notificationsDone = this.#data.migrations.notifications;

      if (!recentsDone) {
        for (const legacy of input.recents) {
          if (!isContainerId(legacy.containerId)) {
            recentsReasked += 1;
            continue;
          }
          if (!isInstant(legacy.askedAt)) {
            recentsReasked += 1;
            continue;
          }
          const installed = input.installed.filter(
            (miniapp) =>
              miniapp.publisherId === legacy.publisherId && miniapp.miniappId === legacy.miniappId,
          );
          if (installed.length !== 1) {
            recentsReasked += 1;
            continue;
          }
          const miniapp = installed[0];
          if (miniapp === undefined) {
            recentsReasked += 1;
            continue;
          }
          const entry: ConsentEntry = {
            publisherId: legacy.publisherId,
            miniappId: legacy.miniappId,
            version: miniapp.version,
            capability: "recents",
            tier: "first-use",
            reason: this.#ports.copy.reasons.recents ?? "recents",
            answer: legacy.state,
            shownAt: legacy.askedAt,
            answeredAt: legacy.askedAt,
            expiresAt: null,
            source: "recents-v1",
          };
          replaceEntry(entries, entry);
          recentsMapped += 1;
        }
      }

      const notifications = !notificationsDone && input.notifications !== null ? "reasked" : "none";

      this.#data = {
        ...this.#data,
        migrations: {
          recents: true,
          notifications: true,
        },
        entries,
      };
      yield* this.#persistEffect();

      return { recentsMapped, recentsReasked, notifications };
    });
  }

  migrateLegacy(input: LegacyConsentInput): Promise<LegacyConsentResult> {
    return Effect.runPromise(this.migrateLegacyEffect(input));
  }

  #ask(
    request: ConsentRequest,
    tier: ConsentTier,
    ask: () => Promise<boolean>,
  ): Effect.Effect<boolean, ConsentRecordError> {
    return Effect.gen({ self: this }, function* (this: ConsentRecord): Effect.gen.Return<
      boolean,
      ConsentRecordError
    > {
      const shownAt = this.#ports.clock.now();
      if (!isInstant(shownAt)) return false;
      const granted = yield* Effect.tryPromise({
        try: () => ask(),
        catch: (cause) =>
          new ConsentRecordError("ask-failed", "the consent question failed", cause),
      });
      const answeredAt = this.#ports.clock.now();
      if (!isInstant(answeredAt)) return false;

      const entry: ConsentEntry = {
        publisherId: request.publisherId,
        miniappId: request.miniappId,
        version: request.version,
        capability: request.capability,
        tier,
        reason: request.reason,
        answer: granted ? "granted" : "denied",
        shownAt,
        answeredAt,
        expiresAt: tier === "token" && granted ? answeredAt + this.#tokenLifetime : null,
        source: "asked",
      };
      const entries = [...this.#data.entries];
      replaceEntry(entries, entry);
      this.#data = { ...this.#data, entries };
      yield* this.#persistEffect();
      return granted;
    });
  }

  /**
   * Write the current record, one writer at a time.
   *
   * A semaphore of one permit, not a stored `Effect`: a stored Effect can be run
   * more than once, so chaining on one re-ran every earlier write and the store saw
   * ten writes for four answers. A permit is a fact about the present, so each write
   * waits for the one in flight and no predecessor is ever re-run. A failed write
   * releases its permit and refuses only its own caller; the next write starts clean,
   * which is the property the record has always had.
   */
  #persistEffect(): Effect.Effect<void, ConsentRecordError> {
    const contents = `${JSON.stringify(this.#data, null, 2)}\n`;
    return Semaphore.withPermits(
      this.#writing,
      1,
    )(
      Effect.tryPromise({
        try: () => this.#ports.storage.write(contents),
        catch: (cause) =>
          new ConsentRecordError(
            "invalid-record",
            "the consent record could not be written",
            cause,
          ),
      }),
    );
  }
}

/**
 * The sentence to show for a quarantine cause.
 *
 * A `ConsentRecordError` carries the decoder's own issue as its `cause`, which is more
 * specific than the summary message on the error itself (`Expected array at
 * ["entries"]` rather than "not this shape"), so that is what a support report needs.
 * Anything else is passed to `describeError` unchanged. The result is one line: the
 * schema formatter's reason can contain a newline and the position arrow.
 */
function underlyingCause(error: unknown): string {
  const cause =
    error instanceof ConsentRecordError && error.cause !== undefined ? error.cause : error;
  return describeError(cause).replace(/\s+/gu, " ").trim();
}

function replaceEntry(entries: ConsentEntry[], entry: ConsentEntry): void {
  const key = keyFor(entry);
  const index = entries.findIndex((candidate) => keyFor(candidate) === key);
  if (index === -1) entries.push(entry);
  else entries[index] = entry;
}
