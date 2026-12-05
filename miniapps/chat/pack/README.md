# Chat's pack source

Chat's renderer built as a signed miniapp. The layout follows
[docs/spec/repo-structure.md R2.2](../../../docs/spec/repo-structure.md#2-miniapps) and the
authoring reference in [Miniapp authoring](../../../docs/developer/reference/miniapp-authoring.md).

This is the first Chat slice: one conversation document, its schema and migration, local
open/save/export/import through the miniapp runtime, and the typed contract declaration. There is
no UI beyond the entry, and no sync, pairing or encryption yet.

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
