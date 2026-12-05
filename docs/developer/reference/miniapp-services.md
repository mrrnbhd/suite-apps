---
audience: developer
---

# Miniapp services

A miniapp runs against one superapp object, `window.suite`, defined by `@suite/miniapp-runtime`. The superapp
installs it before the miniapp's entry runs, and every call is scoped to the miniapp that made it. A miniapp
never imports Electron, Node or Capacitor; it imports the runtime's types and, where a helper earns
its place, its functions.

```ts
import { createMiniappBridge } from "@suite/miniapp-runtime";

const superapp = window.suite;                 // installed by the superapp, not by the miniapp
const record = await superapp.documents.open(id);
```

A superapp builds `window.suite` from one `MiniappTransport`, so Desk, Go and a test superapp share the same
miniapp-facing shape. `createSuperappServices(transport)` gates capabilities and wires lifecycle; a superapp supplies
only the transport. The services a superapp cannot serve are either absent (when the contract makes the
member optional) or refuse with a sentence a miniapp can show. Nothing is a silent no-op.

## Capabilities

A manifest declares what the miniapp may use. `window.suite.capabilities` is the superapp's list narrowed by
the manifest, and `supports(capability)` answers a single question before a call:

```ts
if (superapp.supports("relay")) {
  const socket = await superapp.relay.connect({ url, certificateSha256 });
}
```

| Capability | Service | What it grants |
| --- | --- | --- |
| `documents` | `superapp.documents` | The miniapp's own documents: list, create, open, save, remove. |
| `files` | `superapp.files` | A scoped root with relative paths, plus person-consented external handles. |
| `storage` | `superapp.storage` | A small key-value store, namespaced per miniapp. |
| `recents` | `superapp.recents` | The superapp's recent list, metadata only. |
| `notifications` | `superapp.notifications` | Permission, scheduling and cancellation. |
| `relay` | `superapp.relay` | An opaque frame transport. No general socket. |
| `commands` | `superapp.commands` | Registered commands and a declared provider entry. |
| `identity.miniapp` | `superapp.identity` | The miniapp's derived public identity and a signing call. |
| `network` | `superapp.openExternal` | Open a link outside the miniapp. |

`superapp.info()` returns the superapp's id, name, container id, platform word and served capabilities.
`superapp.launch()` returns why this tab opened: `launcher`, `document`, `create`, `deep-link` or `file`.

## Documents

```ts
interface DocumentsService {
  list(): Promise<readonly DocumentSummary[]>;
  create(name: string): Promise<DocumentSummary>;
  open(id: string): Promise<DocumentRecord | null>;
  save(id: string, bytes: Uint8Array): Promise<DocumentSummary>;
  remove(id: string): Promise<void>;
  reveal?(id: string): Promise<DocumentSummary | null>;
  pendingChanges?(): Promise<readonly string[]>;
  onChanged?(listener: (documentIds: readonly string[]) => void): () => void;
}
```

The superapp carries opaque bytes and a miniapp id. It never parses a document, so a miniapp owns its envelope
and its schema. `open()` returns `null` when the id is not the miniapp's; `reveal()` opens the file
manager at the device copy and the absolute path never crosses. `pendingChanges()` and `onChanged()`
deliver document ids, never paths, and nothing is delivered while the miniapp is closed.

## Files

```ts
interface FilesService {
  list(path?: string): Promise<readonly FileEntry[]>;
  stat(path: string): Promise<FileEntry | null>;
  mkdir(path: string): Promise<void>;
  read(path: string, options?: { maxBytes?: number }): Promise<Uint8Array>;
  write(path: string, bytes: Uint8Array, options?: FileWriteOptions): Promise<FileEntry>;
  rename(from: string, to: string): Promise<void>;
  remove(path: string, options?: { recursive?: boolean }): Promise<void>;
  backup(path: string): Promise<string>;
  lock(path: string): Promise<FileLock>;
  pickOpen(filters?: readonly FileFilter[]): Promise<FileHandle | null>;
  pickSave(suggestedName: string): Promise<FileHandle | null>;
  importFile(handle: FileHandle, name?: string): Promise<FileEntry>;
  importFolder?(destination?: string): Promise<ImportedFolder | null>;
}
```

The first group is the miniapp's own root: relative slash-separated paths, superapp-owned atomic writes,
backups and locks. `expectedMtimeMs` makes a stale writer lose instead of overwriting a newer file.
The second group is the person-consented external surface: a person picks a file or a destination,
and the miniapp reads or writes through a handle without learning the path. `importFile()` and
`importFolder()` copy into the miniapp's root, so the source path never crosses the boundary either.

## Recents and storage

`superapp.recents.list()` returns rows with `miniappId`, `documentId`, `name` and `openedAt`. Another miniapp's
entry keeps its miniapp id and time, because no miniapp may enumerate another miniapp's documents;
`forget(documentId)` removes this miniapp's row and leaves the document.

`superapp.storage` is a small key-value store namespaced per miniapp: `get`, `set`, `delete` and `keys`.

## Identity

`identity.miniapp` gives the miniapp a key derived per `(publisher id, miniapp id)` from the superapp's device key.
The miniapp receives only the public half and a fingerprint; `sign(bytes)` signs the miniapp's own data. A
relay frame, a relay role record and a membership change are refused there, because the relay has its
own keys.

## Relay

```ts
interface RelayService {
  connect(options: { url: string; certificateSha256?: string }): Promise<RelayConnection>;
}

interface RelayConnection {
  send(frame: Uint8Array): Promise<void>;
  onFrame(listener: (frame: Uint8Array) => void): () => void;
  onClose(listener: (reason: string) => void): () => void;
  close(): Promise<void>;
}
```

The superapp opens and pins the socket; frames stay opaque to it. A `wss://` connection requires the
certificate's SHA-256. A superapp without the relay capability leaves `superapp.relay` absent.

## Commands

```ts
superapp.commands.register({ id, title, category?, keybinding?, run });
superapp.commands.execute(id);
superapp.commands.provide(entry, handler);
```

`register()` adds a command the superapp can list and invoke. `provide()` binds an entry the manifest
declares under `contributions.providers`; the superapp invokes only a declared entry, over the scoped
command channel, and hands it a request with no document bytes. A malformed answer is refused rather
than painted.

## Notifications and projections

`superapp.notifications` asks permission, schedules a notification with an epoch-millisecond time, and
cancels one or all. The outcome names `granted`, `denied`, `prompt` or `unsupported`, so a miniapp can
say reminders are blocked instead of going quiet.

`superapp.projections.register(entry, handler)` lets a miniapp format display rows for a declared projection.
The superapp calls only that entry, with a read-only handle to one document it already resolved, and the
superapp schedules and delivers the rows. A superapp without projected reminders leaves `superapp.projections`
absent.

## Theme, title and lifecycle

- `superapp.theme` carries `scheme`, `density` and the resolved `cssVariables`. A miniapp composes
  `@suite/ui` and never invents a palette.
- `superapp.setTitle(title)` renames the tab when the superapp has chrome to rename.
- `superapp.onDeepLink(listener)` delivers a link the superapp routes to an open tab.
- `superapp.lifecycle.onSuspend`, `onResume` and `onFlush` mark the boundaries before a view hides,
  returns or is destroyed.
- `superapp.menuBar` is present only when the superapp draws one bar for every miniapp. A standalone miniapp checks
  for it and renders `<MenuBar>` directly.

## The menu bar

`window.suite.menuBar` is typed in `@suite/miniapp-runtime` and backed by `@suite/contracts/menu-bar`:

```ts
interface MenuBarBridge {
  setSlots(slots: MenuSlots): void;
  onAction(listener: (action: MenuSlotAction) => void): () => void;
}
```

The superapp keeps the two anchors, where a person came from and how they leave, and the miniapp fills the
middle. A miniapp publishes semantic slots and never draws the physical bar; the zones, the takeover rule
and the vocabulary are in [the menu bar reference](../explanation/menu-bar.md). `menuBarBridge()` in
`@suite/ui` answers which case a miniapp is in, from the presence of `window.suite.menuBar`.

## A superapp without Electron

The four assumptions every miniapp makes are the same on any superapp:

1. **A snapshot in, updates out.** The miniapp reads bytes and commits CRDT updates; neither side parses
   the other's document.
2. **Replacement notification.** The miniapp learns when the superapp swaps the document underneath it.
3. **Commands.** Menu and accelerator intents arrive on the command surface.
4. **A platform string**, for diagnostics.

A superapp that supplies these can run a miniapp. It must not expect to supply only these: the pickers and
the relay are how a person reaches a file or another device, and a container needs its own answer for
each.

A miniapp written against an older Electron global (Canvas's `window.suiteDesktop`, Planner's
`window.suitePlanner`, Budget's `window.suiteBudget`) installs that global from `window.suite` in a
prelude, so its renderer is unchanged while the bytes move to the superapp's document store. A new miniapp
can use `window.suite` directly.
