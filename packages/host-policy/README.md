# `@suite/host-policy`

The pure host policy Suite Desk and Suite Go share, with each host keeping its own platform
adapters. Two concerns today: the consent record (S4.2, S4.3), moved from
`hosts/desk/src/consent.ts` and `hosts/go/src/host/consent.ts`, and the encrypted backup container
(S14.1, S14.5, S14.6).

## What it owns

Consent:

- The tier each capability is asked at, and the rule each tier applies.
- The record: one entry per `(publisher, pack, version, capability)`, its grant or denial, when it
  was shown and answered, and a token's expiry.
- Install-time recording, a deliberate re-ask, removal of a pack's answers, and the one-time
  migration of the old `recents` and reminder answers.
- The refusal error a pack surface shows.

Backup:

- The `.suitebackup` container: magic, a readable header with the format version, cipher, scrypt
  parameters, salt, IV and ciphertext length, and one AES-256-GCM ciphertext.
- The encrypted entry table `{kind, path, size, sha256}` in deterministic order, and verification of
  every hash after decryption.
- The one inclusion rule both hosts use: documents, pack files, state and identity are in; caches,
  downloaded archives, pack code, relay state, logs, development files, locks, temporary files and
  `*.corrupt-*` copies are out.
- The distinct refusals for a file that is not a backup, a newer format, a cut file, a wrong
  passphrase or changed bytes, a bad entry hash and unusable KDF parameters.

## What it does not own

No `fs`, `node:*`, Electron, Capacitor, DOM, React or network. The package's `tsconfig` compiles with
`lib: ["ES2023"]`, so a browser or Node global fails the build rather than review. The backup codec
uses `@noble/hashes` for scrypt and the standard `crypto.subtle` for AES-GCM; it reads no file, no
clock and no platform storage. Randomness and the creation time are injectable.

The host keeps:

- Paths and keys: Desk's `consent.json` beside its publisher trust store, Go's `consent` key in the
  shell's key-value store.
- The storage mechanics, including a serialised atomic write and quarantine of a malformed record.
- The clock and the log sink, so a host picks `Date.now` and its own warning prefix.
- Copy: the reason sentence recorded for a capability, the refusal sentence a pack sees, and the
  dialog title, which never enters the policy.
- The backup adapter: enumerating its own data root, the save and open dialogs, the staging directory,
  the pre-restore file and the swap. The codec never touches a file.

## Consent ports

```ts
interface ConsentStorage {
  read(): Promise<string | null>; // null only when the host has no record
  write(contents: string): Promise<void>;
  quarantine(): Promise<void>; // move a malformed record aside
}

interface ConsentClock {
  now(): number;
}

interface ConsentLog {
  warn(message: string, detail: unknown): void;
}

interface ConsentCopy {
  reasons: Partial<Record<PackCapability, string>>;
  denials: Partial<Record<PackCapability, string>>;
  denialFallback(capability: PackCapability): string;
}
```

`ConsentRecord.open({ storage, clock, log, copy })` returns the record. Dialogs, network, crypto and
paths are not ports in this slice because consent never reaches them; each arrives with the policy
that needs it rather than as an unused interface.

## Backup API

```ts
createBackup(entries, passphrase, options?): Promise<Uint8Array>;
openBackup(bytes, passphrase): Promise<{ manifest, entries }>;
classifyBackupPath(relativePath): BackupEntryKind | null;
```

`classifyBackupPath` is the shared inclusion rule; a host's adapter walks its own stores and feeds
`createBackup`.

A bundle carries its KDF parameters, so raising the scrypt cost later does not strand an older file.
The header is the GCM additional authenticated data, so changing a parameter, the salt, the IV or the
size fails authentication. The entry names are inside the ciphertext; only the format metadata is
readable. The accepted read bound is `N <= 2^16`, `r <= 8`, `p <= 2` (about 64 MiB) with a 128 MiB
`maxmem`, so a hostile header cannot force a large allocation. A restored identity is the same key, so
the same derived pack keys come back.

## Consumers

| Host       | Consent adapter                                                      | Backup adapter                                                         |
| ---------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Suite Desk | `hosts/desk/src/consent.ts` — JSON file under the trust root         | `hosts/desk/src/backup.ts` — node filesystem                           |
| Suite Go   | `hosts/go/src/host/consent.ts` — `KeyValueStore` under the shell key | `hosts/go/src/host/backup.ts` — Capacitor + IndexedDB + `localStorage` |

Both consent adapter modules re-export the policy, so a host call site still imports the record from
its own module. Both backup modules import the shared codec and classifier from
`@suite/host-policy/backup`.

## Tests

The consent rules live once, in `src/testing.ts`, and run against every adapter:

```sh
mise exec -- pnpm --filter @suite/host-policy test
mise exec -- pnpm --filter @suite/desk test
mise exec -- pnpm --filter @suite/go-app test
```

The package's own run uses a map. Desk's and Go's test files import the suite through
`@suite/host-policy/testing`, which resolves to source; it is a development entry, excluded from
`dist`, not an API a shipped host imports. The codec's own tests cover round-trip, deterministic
order, wrong passphrase, a changed ciphertext byte, a changed entry hash, truncation, an unknown
version and the exclusion rule.

The package's gate:

```sh
mise exec -- pnpm --filter @suite/host-policy check
mise exec -- pnpm --filter @suite/host-policy test
```

The root prelude runs that test command after the libraries build, so
`node scripts/gate.mjs --prelude` proves this suite on a trunk push even when no
host row runs, and every `--only` row run repeats it.
