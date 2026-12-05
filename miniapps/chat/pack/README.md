# Chat's pack source

Chat's renderer built as a signed miniapp. The layout follows
[docs/spec/repo-structure.md R2.2](../../../docs/spec/repo-structure.md#2-miniapps) and the
authoring reference in [Miniapp authoring](../../../docs/developer/reference/miniapp-authoring.md).

Chat has one conversation document, its schema and migration, local
open/save/export/import through the miniapp runtime, pairing with the existing friend code, MLS
frames over a relay with reconnect and backfill, a minimal encrypted-at-rest envelope, and a
conversation surface on `@suite/ui` with pairing, relay configuration and file controls. The full
encrypted workspace (#593) is still to come.

- `miniapp.json` is the source manifest. Its `version` tracks the app version in
  `miniapps/chat/package.json`, and its `documents` entry declares the conversation format at
  `CHAT_SCHEMA_VERSION` from `src/schema.ts`.
- `src/contract.ts` is the typed form of that manifest, written with `defineMiniapp` from
  `@suite/miniapp`. `contract.test.ts` keeps it equal to the JSON the build signs.
- `src/schema.ts` owns the `suite.chat.conversation` schema, its decode and its v0 migration. The
  document is decoded once at the boundary; duplicate message ids are refused.
- `src/document.ts` is the only writer of a conversation. Messages are append-only, with an explicit
  `sequence` plus `sentAt` so ordering is total and stable across reload.
- `src/runtime.ts` opens, saves, exports and imports through `@suite/miniapp-runtime`'s
  `DocumentReplica` and the superapp document service.
- `src/readState.ts` keeps per-device read state in the superapp's key-value store, never in the
  shared document.
- `src/atRest.ts` wraps a document snapshot in the minimal v2 envelope from `@suite/sync` when a
  caller supplies a workspace key. This slice does not wire that key, so the superapp currently stores
  the plaintext Loro snapshot and export stays plaintext JSON.
- `src/sync/` owns pairing, the installation key and the conversation's MLS group over the shared
  `@suite/miniapp-runtime/relay` lifecycle. `control.ts` keeps the workspace id and turns the runtime
  into the friend code, invitation, join and relay doors the surface calls; `files.ts` puts the shared
  stores in the miniapp's scoped files; `transport.ts` adapts the host's opaque relay socket. The relay
  sees an opaque workspace id, never the conversation id, title or a message. The `files` grant also
  carries the installation's private identity key, contacts and workspace id, and the person-consented
  picker that export/import use. They are plaintext in the miniapp's own store in this build.
- `src/renderer/` is the conversation surface: `ChatApp` composes `@suite/ui` primitives, `atoms.tsx`
  owns the state and commands through `@effect/atom-react`, and `port.ts` is the seam between the
  atoms and the document runtime. `PairingDialog`, `RelayDialog` and `FilesDialog` are the three
  utility surfaces; `FriendQr` draws the matrix `@suite/sync` owns. Workbench stories live in
  `src/renderer/workbench/`.
- `vite.config.ts` builds into `miniapps/chat/.dev/pack` and copies the source manifest beside the
  entry.

## Commands

```sh
mise exec -- pnpm --filter @suite/chat run build
mise exec -- pnpm --filter @suite/chat run check
mise exec -- pnpm chat:miniapp
```

`pnpm chat:miniapp` signs the built directory with the pinned miniapp key; a key whose public half
does not match `SUITE_MINIAPP_PUBLIC_KEY` is refused before anything is signed.
