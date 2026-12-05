---
audience: developer
---

# File formats

Each app owns one document format. The files are ordinary files on disk; the container never parses
them.

## Where files live

| App | Folder | Extension |
| --- | --- | --- |
| Suite Canvas (miniapp) | the superapp's document store; `.canvas` for export and import | `.canvas` |
| Suite Planner (miniapp) | the superapp's document store; `.planner` for export and import | `.planner` |
| Suite Budget (miniapp) | the superapp's document store; `.budget` for export and import | `.budget` |

The last Canvas, Planner and Budget Flatpaks wrote `~/Documents/Suite/Canvas`,
`~/Documents/Suite/Planner` and `~/Documents/Suite/Budget`, which are import sources now that their
shells are retired. The Canvas Flatpak had its own library override; its miniapp uses the superapp's
document store and the superapp's save and open pickers.

## Superapp documents

The superapp's document service keeps a miniapp's documents under its own data root, one folder per
container and miniapp:

```
<superapp data root>/documents/<container>/<miniapp>/<name>
```

That is the first-party publisher's layout, kept so an existing install is not moved. A miniapp from
another publisher is rooted at `documents/<publisher>/<container>/<miniapp>/`, because the install
identity is `(publisher id, miniapp id)` (S2.2): a different publisher under the same miniapp id starts
with no documents. The header's `publisher` field names the owner, and a header that names another
publisher is refused like one that names another miniapp.

Each file is a superapp-owned envelope (S6.1). The miniapp's bytes are the payload at the end of the file;
the superapp writes and reads the rest and never parses the payload.

```
offset 0    8 bytes   magic, the ASCII text "SUITEDOC"
offset 8    2 bytes   envelope version, big-endian (1 today)
offset 10   4 bytes   header length, big-endian
offset 14   n bytes   header: canonical UTF-8 JSON, keys in this order —
                      documentId, miniappId, payloadChecksum, payloadLength, publisher, schemaVersion
offset 14+n           payload: exactly payloadLength bytes and no trailer
```

`payloadChecksum` is `sha256:` plus the lower-case hex digest of the payload bytes as stored. The
header is canonical by construction — a fixed key order, no whitespace and no optional fields — so
two superapps encode the same header as the same bytes. An unknown header key is a corrupt header, not a
field to ignore: a newer envelope raises the envelope version instead.

The superapp owns durability (S6.2). Writes to one document are serialized; each write goes to a
temporary `<name>.tmp-<id>`, is flushed, and is renamed over the document; the previous copy stays
beside it as `<name>.bak`. On open, an unfinished temporary file is discarded, and a document that is
missing while its `.bak` is present is restored from the backup. A file whose header or checksum does
not verify is renamed to `<name>.corrupt-<timestamp>` and refused, so the person keeps the only copy
and no fresh document is created in its place.

### Declaring a miniapp's documents

A miniapp owns its schema. It declares each document in the manifest (S6.3):

```json
"documents": [
  {
    "id": "note",
    "format": "suite.note",
    "version": 3,
    "mode": "single",
    "migrations": [
      { "from": 1, "to": 2, "entry": "migrate-1-2.html" },
      { "from": 2, "to": 3, "entry": "migrate-2-3.html" }
    ],
    "projection": "project.html"
  }
]
```

| Field | Meaning |
| --- | --- |
| `id` | The document name inside `<dataRoot>/documents/<container>/<miniapp>/`. |
| `format` | The payload format the miniapp writes; the superapp never interprets it. |
| `version` | The schema version a current document carries. |
| `name` | The display noun a superapp's picker uses: `{ "singular": "Canvas", "plural": "Canvases" }`. Optional; absent means "document". |
| `mode` | `single` or `multi`; optional when the miniapp has one answer. |
| `migrations` | Ordered `{from, to, entry}` steps that reach `version`. |
| `projection` | A read-only entry that turns the current payload into a widget view. |

The superapp stamps the declared `version` into the envelope and refuses a document above it. A miniapp that
writes one format under many document names declares it once with `mode: "multi"`; Budget is the
worked example (`budget`, `suite.budget.snapshot`, version `1`). The superapp uses that declaration for
every name in the miniapp, so a library of budgets shares one schema answer rather than one declaration
per file.

The manifest schema validates the shape, and the superapp validates the chain before it writes: every
step must advance the schema, exactly one step may leave a version, no step may pass `version`, and
the chain must reach it. A gap or a fork refuses the migration and leaves the document alone.

Before the first step the superapp copies the whole envelope to `<name>.bak`; it then invokes each
declared entry with a handle scoped to that one document, no path and no sibling. The entry is miniapp
code and runs in the miniapp's renderer; the superapp passes the payload bytes in and out and never parses
them. After a step it stamps the envelope header with the step's `to` version. The envelope's schema
version is the record that a step ran, so running the same migration again invokes no entry and
leaves the document unchanged (S6.6).

An entry that cannot finish puts the backup back: the document is readable again at its old schema,
and the backup stays beside it. A projection runs only when the schema is current and writes nothing.
Migrating an app's own document remains the app's job; this is the superapp's declared-entry path, not a
replacement for Canvas, Planner or Budget's migration code.

## `.suitebackup`

The superapp backup is one encrypted container for a whole installation. It is written by the `Backup`
section in Settings and opened by the same surface. It is not a miniapp document and no miniapp parses it.

```
offset 0    8 bytes   magic, the ASCII text "SUITEBKP"
offset 8    2 bytes   container version, big-endian (1 today)
offset 10   4 bytes   header length, big-endian
offset 14   n bytes   header: canonical UTF-8 JSON —
                      cipher, format, iv, kdf, salt, size, version
offset 14+n           AES-256-GCM ciphertext, including the tag
```

The header records everything decryption needs and nothing about the contents:

| Field | Meaning |
| --- | --- |
| `format` | `suite.backup`. |
| `version` | The container version; an unknown version is refused, not guessed. |
| `cipher` | `AES-256-GCM`. |
| `kdf` | `scrypt` with explicit `N`, `r`, `p` and `dkLen`; the defaults are `2^15`, `8`, `1`, `32`. The accepted read bound is `N <= 2^16`, `r <= 8`, `p <= 2` (about 64 MiB), so a hostile header cannot force a large allocation on a phone. |
| `salt` | 16–64 random bytes, hex. |
| `iv` | 12 random bytes, hex. |
| `size` | The ciphertext length including the tag, so a cut file is visible before decryption. |

The whole header is the GCM additional authenticated data, so changing a KDF parameter, the salt, the
IV or the size fails authentication rather than deriving a different key silently. The header carries
no document or file name.

The plaintext is a four-byte big-endian manifest length, the manifest JSON, then every entry's bytes
in manifest order:

```json
{
  "format": "suite.backup.payload",
  "version": 1,
  "superapp": "desk",
  "createdAt": 1764800000000,
  "entries": [
    { "kind": "document", "path": "documents/suite/planner/notes", "size": 1422, "sha256": "…" }
  ]
}
```

`superapp` is `desk` or `go`. The two superapps use different paths and stores, so a bundle moves between
machines of the same superapp only; `openBackup` refuses the other superapp's bundle before returning an entry.
Cross-superapp portability is #575 and depends on the portable identity in S2.8.

Entries are sorted by `path`, then `kind`, so two backups of the same content have the same table
order. Four kinds exist:

| Kind | Path |
| --- | --- |
| `document` | `documents/**` |
| `miniapp-file` | `files/**` on Desk and `miniapp-files/**` on Go |
| `state` | `trust/**`, `screens/**`, `theme.json`, `recents.json`, `reminders.json`, `spaces.loro`, the Screen index, the installed-app metadata, and Go's `state/local-storage.json` and `state/documents.json` |
| `identity` | `identity/**` (the device key) |

Every entry's length and SHA-256 are checked after decryption. One mismatch refuses the whole bundle,
so a restore never writes half a set. The read path also re-applies the inclusion rule: a manifest
path that does not match its kind, or that leaves the root, is refused before a byte is written.

A wrong passphrase and a changed ciphertext byte share one sentence, because GCM cannot tell them
apart without becoming a passphrase oracle. A cut file, an unknown format version, a bad entry hash, an
oversized bundle and the other superapp's bundle each have their own sentence, and nothing is written.

The read has a budget. The container is capped before decrypt (default 512 MiB, Suite Go 256 MiB).
After decrypt, the manifest length, entry count, per-entry size and total entry bytes are capped again;
Suite Go uses 8 MiB, 20,000 entries, 64 MiB per entry and 256 MiB total. A bundle over a cap is
refused before the caller sees an entry.

Caches, downloaded miniapp archives, the installed miniapp code, relay state, logs, development miniapps, lock
files, temporary files and `*.corrupt-*` or quarantine copies are excluded. The installed-app list is
recorded instead. It is a record for the person; Suite does not reinstall the code automatically, and a
Desk restore removes the installed miniapp code with the root.

A restore decrypts in memory, writes the entries to a 0700 staging directory beside the data root on
the same filesystem, and fsyncs the files before the swap. It writes a pre-restore backup of the
existing root with its own random key (saved beside it as a 0600 `.key` file), writes a recovery marker
with the exact phase, moves the old root aside, renames the staged tree into place, and only then
removes the old tree. A failure before the rename leaves the old data untouched; a failure during it
puts the old root back; if that rollback also fails, the superapp stops so the next start can restore the
replaced tree. The marker lets the next start put a replaced tree back after a crash between the two
renames, and a recreated root beside an `old-moved` marker is not trusted. If both roots are missing,
the next start restores the pre-restore bundle automatically; if that fails, the start error names the
bundle and its `.key` and the superapp stops rather than opening empty. The device identity may replace
this device's key, but declining keeps the current key; a bundle with no identity also leaves the
current key alone.

The sync relay store is not in a bundle. Frames and signed role records stay on the relay.

## `.canvas`

Canvas writes a JSON envelope whose `kind` is `suite.canvas` and whose `version` is 3 (a `.suite`
file was v1 and v2; the app still accepts it). The envelope carries:

- the Loro snapshot as base64;
- a manifest with counts of boards, cards, types and tags;
- attachments, each as base64 with MIME type, name and dimensions, so an image travels inside the
  file rather than beside it.

The document is opaque to the app; only `miniapps/canvas/src/graph` may interpret it. Canvas also exports
readable JSON and Markdown, and can write an exact backup that restores byte-for-byte.

## `.planner`

Planner writes JSON with `formatVersion`, `schemaVersion`, `workspaceId`, `createdAt` and a base64
Loro `snapshot`. The miniapp keeps its documents in the superapp's document store; export writes a `.planner`
file and import decodes it. The retired Electron shell kept the atomic temp-then-rename write and one
rolling backup (`workspace.backup.planner`) beside a document, and those existing files are an import
source now.

## `.budget`

Budget exports JSON containing a base64 Loro snapshot plus its format and schema versions. The miniapp
keeps its documents in the superapp's document store and writes a `.budget` file only for export; import
decodes it and refuses a newer file rather than treating it as damaged. The retired Electron shell
kept seven daily backups beside a document under `.backups/`, with its library index (`library.json`)
and `recovered/` in the application directory; those existing files are an import source now.

## Sync relay store

The relay is not a document store. For each workspace it keeps append-only JSONL files in its data
directory:

```
<workspaceId>.frames.jsonl    sealed frames with the position the relay assigned
<workspaceId>.roles.jsonl     signed role records
<workspaceId>.invites.jsonl   signed, single-use invitations
<workspaceId>.keys.jsonl      pinned device keys and names
<workspaceId>.removed.jsonl   signed removals
```

A frame carries a readable header and a base64 MLS payload the relay never opens. There is no
`membership.json`, no `snapshot.loro` and no version vector. Retention drops the oldest frames, but
the surviving positions are not renumbered.

## Opening a file another version wrote

Each app records two numbers: a **format** version for the envelope and a **schema** version for the
document inside it. They answer different questions, and the rule that follows is the same in each
app:

- **An older document opens.** The app migrates it on open: every field a later schema added has a
  default, the migration writes the current schema number before any record is read, and the file
  carries the new version at its next save. Planner's schema 2 is the worked example: it added a
  nullable settings field, and the fixture written by schema 1 opens with its task and project
  intact.
- **A newer document is refused.** An app that sees a schema or format version above its own stops,
  leaves the file untouched and names itself and both numbers: "This workspace uses Suite Planner
  schema 3; this build understands up to 2. Open it in a newer Suite Planner." It does not fall back
  to a backup, open recovery mode, or invent a fresh document over the newer file.
- **Nothing is silently downgraded.** A file is rewritten only by the version that understands it,
  so opening with an older build never writes an older schema over newer data.

Planner enforces this in `decodeWorkspaceFile` and again in `WorkspaceDocument.fromSnapshot`, because
a file can arrive through the store, the superapp catalogue or a file picker. Budget checks both numbers on import
and refuses a newer file rather than treating it as damaged. Canvas has checked its envelope and
schema versions since the legacy `suite.workspace` kind and migrates that kind on import.

Superapp documents use the same rule at two levels (S6.4). The **envelope** version belongs to the superapp:
a file above it is refused with a sentence naming both versions and the file's path in the data root,
and the superapp does not touch it, fall back to `.bak` or create a fresh document in its place. The
**schema** version belongs to the miniapp: the superapp compares it with the version the miniapp's manifest
declares — 1 when it declares nothing (S6.3) — and refuses a newer one the same way.
A file with no `SUITEDOC` magic was written before the envelope; this build refuses it and leaves its
bytes untouched until the miniapp schema work supplies a migration.

## Encryption and backups

A `.suitebackup` bundle is encrypted and is the whole-installation backup: see [`.suitebackup`](#suitebackup).
The apps' own `.canvas`, `.planner` and `.budget` files are not encrypted; anyone with one can read
it. Use OS disk encryption for those, and keep the per-app rolling copies as the fallback. The sync
relay stores sealed frames and binds to loopback by default; off loopback it serves `wss://` with a
self-signed certificate the app pins, so the header and the signed records beside the frames are
visible to the relay but not to a passive network attacker.

The Canvas, Planner and Budget module notes describe each app's records and write path.
