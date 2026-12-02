---
audience: developer
---

# Pack services

A pack runs against one host object, `window.suite`, defined by `@suite/pack-runtime`. The host
installs it before the pack's entry runs, and every call is scoped to the pack that made it. A pack
never imports Electron, Node or Capacitor; it imports the runtime's types and, where a helper earns
its place, its functions.

```ts
import { createPackBridge } from "@suite/pack-runtime";

const host = window.suite;                 // installed by the host, not by the pack
const record = await host.documents.open(id);
```

A host builds `window.suite` from one `PackTransport`, so Desk, Go and a test host share the same
pack-facing shape. `createPackHost(transport)` gates capabilities and wires lifecycle; a host supplies
only the transport. The services a host cannot serve are either absent (when the contract makes the
member optional) or refuse with a sentence a pack can show. Nothing is a silent no-op.

## Capabilities

A manifest declares what the pack may use. `window.suite.capabilities` is the host's list narrowed by
the manifest, and `supports(capability)` answers a single question before a call:

```ts
if (host.supports("relay")) {
  const socket = await host.relay.connect({ url, certificateSha256 });
}
```

| Capability | Service | What it grants |
| --- | --- | --- |
| `documents` | `host.documents` | The pack's own documents: list, create, open, save, remove. |
| `files` | `host.files` | A scoped root with relative paths, plus person-consented external handles. |
| `storage` | `host.storage` | A small key-value store, namespaced per pack. |
| `recents` | `host.recents` | The host's recent list, metadata only. |
| `notifications` | `host.notifications` | Permission, scheduling and cancellation. |
| `relay` | `host.relay` | An opaque frame transport. No general socket. |
| `commands` | `host.commands` | Registered commands and a declared provider entry. |
| `identity.pack` | `host.identity` | The pack's derived public identity and a signing call. |
| `network` | `host.openExternal` | Open a link outside the pack. |

`host.info()` returns the host's id, name, container id, platform word and served capabilities.
`host.launch()` returns why this tab opened: `launcher`, `document`, `create`, `deep-link` or `file`.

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

The host carries opaque bytes and a pack id. It never parses a document, so a pack owns its envelope
and its schema. `open()` returns `null` when the id is not the pack's; `reveal()` opens the file
manager at the device copy and the absolute path never crosses. `pendingChanges()` and `onChanged()`
deliver document ids, never paths, and nothing is delivered while the pack is closed.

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

The first group is the pack's own root: relative slash-separated paths, host-owned atomic writes,
backups and locks. `expectedMtimeMs` makes a stale writer lose instead of overwriting a newer file.
The second group is the person-consented external surface: a person picks a file or a destination,
and the pack reads or writes through a handle without learning the path. `importFile()` and
`importFolder()` copy into the pack's root, so the source path never crosses the boundary either.

## Recents and storage

`host.recents.list()` returns rows with `packId`, `documentId`, `name` and `openedAt`. Another pack's
entry keeps its pack id and time, because no pack may enumerate another pack's documents;
`forget(documentId)` removes this pack's row and leaves the document.

`host.storage` is a small key-value store namespaced per pack: `get`, `set`, `delete` and `keys`.

## Identity

`identity.pack` gives the pack a key derived per `(publisher id, pack id)` from the host's device key.
The pack receives only the public half and a fingerprint; `sign(bytes)` signs the pack's own data. A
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

The host opens and pins the socket; frames stay opaque to it. A `wss://` connection requires the
certificate's SHA-256. A host without the relay capability leaves `host.relay` absent.

## Commands

```ts
host.commands.register({ id, title, category?, keybinding?, run });
host.commands.execute(id);
host.commands.provide(entry, handler);
```

`register()` adds a command the host can list and invoke. `provide()` binds an entry the manifest
declares under `contributions.providers`; the host invokes only a declared entry, over the scoped
command channel, and hands it a request with no document bytes. A malformed answer is refused rather
than painted.

## Notifications and projections

`host.notifications` asks permission, schedules a notification with an epoch-millisecond time, and
cancels one or all. The outcome names `granted`, `denied`, `prompt` or `unsupported`, so a pack can
say reminders are blocked instead of going quiet.

`host.projections.register(entry, handler)` lets a pack format display rows for a declared projection.
The host calls only that entry, with a read-only handle to one document it already resolved, and the
host schedules and delivers the rows. A host without projected reminders leaves `host.projections`
absent.

## Theme, title and lifecycle

- `host.theme` carries `scheme`, `density` and the resolved `cssVariables`. A pack composes
  `@suite/ui` and never invents a palette.
- `host.setTitle(title)` renames the tab when the host has chrome to rename.
- `host.onDeepLink(listener)` delivers a link the host routes to an open tab.
- `host.lifecycle.onSuspend`, `onResume` and `onFlush` mark the boundaries before a view hides,
  returns or is destroyed.
- `host.menuBar` is present only when the host draws one bar for every pack. A standalone pack checks
  for it and renders `<MenuBar>` directly.

## The menu bar

`window.suite.menuBar` is typed in `@suite/pack-runtime` and backed by `@suite/contracts/menu-bar`:

```ts
interface MenuBarBridge {
  setSlots(slots: MenuSlots): void;
  onAction(listener: (action: MenuSlotAction) => void): () => void;
}
```

The host keeps the two anchors, where a person came from and how they leave, and the pack fills the
middle. A pack publishes semantic slots and never draws the physical bar; the zones, the takeover rule
and the vocabulary are in [the menu bar reference](../design/menu-bar.md). `menuBarBridge()` in
`@suite/ui` answers which case a pack is in, from the presence of `window.suite.menuBar`.

## A host without Electron

The four assumptions every pack makes are the same on any host:

1. **A snapshot in, updates out.** The pack reads bytes and commits CRDT updates; neither side parses
   the other's document.
2. **Replacement notification.** The pack learns when the host swaps the document underneath it.
3. **Commands.** Menu and accelerator intents arrive on the command surface.
4. **A platform string**, for diagnostics.

A host that supplies these can run a pack. It must not expect to supply only these: the pickers and
the relay are how a person reaches a file or another device, and a container needs its own answer for
each.

A pack written against an older Electron global (Canvas's `window.suiteDesktop`, Planner's
`window.suitePlanner`, Budget's `window.suiteBudget`) installs that global from `window.suite` in a
prelude, so its renderer is unchanged while the bytes move to the host's document store. A new pack
can use `window.suite` directly.
