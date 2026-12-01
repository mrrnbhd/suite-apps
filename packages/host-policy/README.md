# `@suite/host-policy`

The pure host policy Suite Desk and Suite Go share, with each host keeping its own platform
adapters. One concern today: the consent record (S4.2, S4.3), moved from
`hosts/desk/src/consent.ts` and `hosts/go/src/host/consent.ts`.

## What it owns

- The tier each capability is asked at, and the rule each tier applies.
- The record: one entry per `(publisher, pack, version, capability)`, its grant or denial, when it
  was shown and answered, and a token's expiry.
- Install-time recording, a deliberate re-ask, removal of a pack's answers, and the one-time
  migration of the old `recents` and reminder answers.
- The refusal error a pack surface shows.

## What it does not own

No `fs`, `node:*`, Electron, Capacitor, DOM, React or network. The package's `tsconfig` compiles with
`lib: ["ES2023"]`, so a browser or Node global fails the build rather than review.

The host keeps:

- Paths and keys: Desk's `consent.json` beside its publisher trust store, Go's `consent` key in the
  shell's key-value store.
- The storage mechanics, including a serialised atomic write and quarantine of a malformed record.
- The clock and the log sink, so a host picks `Date.now` and its own warning prefix.
- Copy: the reason sentence recorded for a capability, the refusal sentence a pack sees, and the
  dialog title, which never enters the policy.

## Ports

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

## Consumers

| Host       | Adapter                                                              | Entry                      |
| ---------- | -------------------------------------------------------------------- | -------------------------- |
| Suite Desk | `hosts/desk/src/consent.ts` — JSON file under the trust root         | `openConsentRecord(path)`  |
| Suite Go   | `hosts/go/src/host/consent.ts` — `KeyValueStore` under the shell key | `openConsentRecord(store)` |

Both adapter modules re-export the policy, so a host call site still imports the record from its own
module.

## Tests

The rules live once, in `src/testing.ts`, and run against every adapter:

```sh
mise exec -- pnpm --filter @suite/host-policy test
mise exec -- pnpm --filter @suite/desk test
mise exec -- pnpm --filter @suite/go-app test
```

The package's own run uses a map. Desk's and Go's test files import the suite through
`@suite/host-policy/testing`, which resolves to source; it is a development entry, excluded from
`dist`, not an API a shipped host imports.

The package's gate:

```sh
mise exec -- pnpm --filter @suite/host-policy check
mise exec -- pnpm --filter @suite/host-policy test
```

The root prelude runs that test command after the libraries build, so
`node scripts/gate.mjs --prelude` proves this suite on a trunk push even when no
host row runs, and every `--only` row run repeats it.
