---
audience: developer
---

# Domain miniapps on Android

This page describes how a miniapp arrives on an Android phone: the signed archive, the catalogue,
installing from a row, the capabilities a miniapp may declare, and the frame it runs in.

**Words.** A _domain_ is Canvas, Planner or Budget — an area of the product, and the word these docs use.
An _app_ is what a person sees: the desktop launcher says "Install Suite Canvas" and "Install or update one
app", so the shell's copy says "Install an app" and its section is headed "Apps". A _pack_ is the file that
carries an app's code. Three words for three different things, and the UI never uses the middle one for the
wrong one. This is the WeChat mini-program model with a signature: a small superapp,
and functional packages that are installed and removed on demand.

## The pipeline, proven on a device

| Step                                | Where                                           | Verified                                                                   |
| ----------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------- |
| Build a directory of files          | `scripts/miniapp.mjs --dir`                        | 3 files, 0.3 KiB                                                           |
| Hash every file, canonicalise, sign | `miniapp.mjs` + `canonicalManifestBytes`           | Ed25519 over the manifest, SHA-256 per file                                |
| Install from bytes                  | `readMiniappArchive` + `src/superapp/miniapps.ts`         | Signature and every hash checked, files written to `miniapps/<id>/<version>/` |
| Import the installed entry          | `import(entryUrl)`                              | `probe-miniapp-loaded` exported and read back                                 |
| Re-verify before offering a miniapp    | `discover()`                                    | Every installed file re-hashed; a tampered miniapp is not listed              |
| Its relative assets resolve         | `fetch(new URL('./assets/note.txt', entryUrl))` | `hello from a miniapp asset`                                                  |
| Its WASM instantiates               | `WebAssembly.instantiate` on a relative `.wasm` | 8 bytes, instantiated                                                      |
| Uninstall returns the space         | `Filesystem.rmdir` on `miniapps/<id>`              | 38 KiB → 4 KiB                                                             |
| An untrusted signer is refused      | `verifyMiniappSignature`                           | `reason: "unsigned"`                                                       |
| A tampered file is refused          | `verifyMiniappFiles`                               | `reason: "hash"`                                                           |

## The archive is untrusted

`install` no longer hands the bytes to `unzipSync`. It calls the shared
`readMiniappArchive` from `@suite/superapp-runtime/archive`, the same reader the desktop superapp uses. The
reader streams the zip, checks each entry's declared size before decompressing it and the bytes
actually produced after, and refuses unsafe paths, duplicate names, symlinks and other non-regular
entries, too many files, and totals past its caps. The loader then refuses an archive with no
`miniapp.json`, a manifest this build cannot parse, an unlisted file, a missing listed file, a
signature it does not trust, or a file whose hash does not match.

The caps are the parser's defaults — 64 MiB compressed, 64 MiB per file, 128 MiB total and 2048
entries — plus `MAX_ARCHIVE_BYTES`, which the store passes explicitly. Only files the manifest
lists are written, so an extra entry in the archive never reaches the disk.

**One manifest form, not two.** `canonicalManifestBytes` is imported from `@suite/miniapp`, the same
function `scripts/miniapp.mjs` signs with. Go used to rebuild the canonical bytes from the fields it
parsed, which agreed with the desktop only for miniapps a Go build had signed: `description`,
`optionalCapabilities`, `documents` and `contributions` were dropped on the way in. The shared
function is why a `.suiteminiapp` built once verifies with the same signature on either superapp.

**Loading re-checks the disk, not just the manifest.** `discover` parses the installed manifest,
verifies its signature, compares the directory's file set with the manifest, and re-hashes every
listed file. A miniapp whose bytes changed after install is refused and reported through
`issues()` with the same `files` reason install uses, rather than being offered as a module that
will run something other than what was signed. The one exception is the superapp's own bootstrap
wrapper (`__suite-superapp.html`): it is generated from the verified entry on every mount, is never a
manifest payload, and a manifest that tries to list that name is refused.

## `window.suite` arrives before the miniapp's first line

The miniapp contract is superapp-agnostic: a miniapp reads `window.suite` and never learns whether it is on
Desk or Go. On Go the shell writes the wrapper beside the verified entry and loads it through the
same `/_capacitor_file_/` URL, so relative assets still resolve. The wrapper puts `miniapp-bootstrap.js`
ahead of the miniapp's first script; that bootstrap reads its miniapp id, capability list and theme from
the tag, opens a `suite.frame.v1` channel, and installs `window.suite` from
`@suite/miniapp-runtime`'s `createSuperappServices`. The verified entry itself is untouched, so its digest and
its Content-Security-Policy still hold.

## The catalogue reads the same index as the desktop

**Browse apps** on home shows what the published index offers next to what is installed. The
index is `https://flatpak.suite.run/index.json`, the same URL the desktop shell reads, and it is
verified by `@suite/miniapp`'s `parseMiniappIndexJson` and `verifyMiniappIndex` — Go does not implement a
second parser. The operator key is pinned once in `packages/miniapp/src/pinnedKey.ts` and imported by
both superapps, so a rotation is one constant and one release rather than two edits that can disagree.

Every one of these is a refusal before a row appears, not a warning beside it:

| Refusal                             | Check                                 |
| ----------------------------------- | ------------------------------------- |
| unsigned or malformed               | `parseMiniappIndexJson`                  |
| changed after signing               | an operator signature does not verify |
| a key this superapp does not pin        | the pinned operator key               |
| expired                             | `expires` against the phone's clock   |
| lower `sequence`                    | the recorded head                     |
| broken `previous` chain             | the recorded head's digest            |
| fewer signatures than the threshold | `threshold` in the signed bytes       |

The head is written to the app's key-value store only after every check passed, so a lower
sequence or a broken chain is refused on the next launch as well. Refreshing on the same index is
not a replay: the bytes are identical, so the signature and expiry are checked again and the head
stays where it was. Nothing about the phone is sent: one request for the index and one for the
archive a person chose, each with an `accept` header only.

## Installing from a row

The index entry's `sha256` and `size` are checked before the zip reader opens the archive
(S12.7), and the manifest's id and version must match the row that was displayed. The layout is
the desktop's: `<dataRoot>/miniapps/<id>/<version>/`, highest valid semver active. The desktop does
not put the publisher id in that path — it keeps a `publisher.json` beside the versions — so Go
matches the path exactly rather than inventing `miniapps/<publisher>/<id>/`.

| Action    | What happens on disk                                                             |
| --------- | -------------------------------------------------------------------------------- |
| Install   | A new `<id>/<version>/` is written into a `.tmp-` sibling and renamed into place |
| Update    | A second version directory appears; the previous one stays for rollback          |
| Reinstall | The same version is swapped through a backup after the new files verified        |
| Remove    | `miniapps/<id>` is removed; the miniapp's documents live outside it and stay           |

A failed install or update leaves the previous version active: the new files were never renamed
into a version directory, and the swap restores the old directory if the rename fails. Removal
asks once and says the documents stay.

## The capabilities a miniapp may declare

Go serves `documents`, `storage`, `files`, `recents`, `notifications`, `network` and `identity.miniapp`
to a miniapp. It does not serve `relay` or `commands`; a miniapp that asks for one of those is refused at
install **and** on every load, and the sentence names the capability rather than hiding the miniapp. The
desktop has its own list because it serves a different surface; both refuse a miniapp they cannot run
instead of installing it.

`identity.miniapp` gives a mounted miniapp the public half of the key derived over `(publisher, miniapp)` and a
superapp-mediated sign call for its own data; the device key and the derived secret stay in the superapp. A
`network` miniapp must carry a non-empty `network.allow` list of exact `https://` or `wss://` origins;
an empty list is refused, never read as permission to reach anything (S4.4).

`files` is the miniapp's own scoped store plus the platform picker and share sheet. A miniapp sees relative
paths inside its root; another miniapp's root, a climb and an absolute path are refused before a
filesystem call. [The contract](../reference/go/contract.md#files-belong-to-one-miniapp) states the refusals and the
atomic-write rule.

## Why `/_capacitor_file_/` is the whole trick

A miniapp's code, WASM and fonts have to resolve against the miniapp's own directory, or every domain would
need its own server or its own origin. Capacitor's local server proxies `/_capacitor_file_/<absolute
path>` to the real filesystem (`WebViewLocalServer.java:682`), so an installed miniapp is served from
`https://localhost` like the shell's own bundle. `import.meta.url` inside a miniapp is the miniapp's URL, so a
relative `./assets/x.wasm` resolves to the miniapp. No second server, no custom scheme, no `blob:` origin.

## Superapping modes, and what "isolated" means

`isolation: "shared" | "isolated"` on the manifest. An `isolated` miniapp's entry is an HTML page and it
renders in its own `<iframe>`; a `shared` miniapp's entry is a module.

Verified on the emulator with a real miniapp: the frame loads `…/miniapps/probe/2.0.0/index.html`, its
`contentWindow` is a separate realm, the miniapp calls `ready` and gets `module probe` back, creates a
document through the superapp, saves twice, and the text is still there after leaving and reopening.

|              | `shared`                     | `isolated`                                       |
| ------------ | ---------------------------- | ------------------------------------------------ |
| Document     | The shell's                  | Its own                                          |
| React        | One, shared                  | Its own bundle                                   |
| CSS          | Shares the shell's preflight | Its own scope                                    |
| Heap / crash | Shared                       | **Shared — an iframe is not a separate process** |

**Measured, not assumed.** A miniapp that holds 640 MB in the frame, read back through the shell:

|                          | Shell JS heap |
| ------------------------ | ------------- |
| Before opening the frame | 14 MB         |
| Frame open, empty        | 14 MB         |
| Frame holding 640 MB     | **14 MB**     |

So the frame has its own JS heap: a runaway domain exhausts its own isolate and throws there rather
than starving the shell. That is stronger than "an iframe is not a process" implies, and it means
document isolation covers the failure that actually happens — a domain allocating without bound.

What it still does not cover is **process-level** memory: the frame and the shell share a renderer
process, so if total RSS exceeds what Android allows, the whole process goes. Whether that matters for
Canvas is a measurement against Canvas, not an argument.

## The durability boundary

A miniapp owns its document, so the shell can carry it but cannot write it. At the boundaries a phone
gives us — foreground loss, leaving the module, closing the app — the shell sends the miniapp a
`flush` control on the frame protocol and waits for the reply before removing the frame. The miniapp
answers only after its own write settles, or with a failure the shell can report.

Control ids are negative. The miniapp's requests count up from 1, so a control reply can never be
mistaken for a reply to a request when both are in flight. This is generic: the shell says
"flush", not "save Planner".

Planner is the first miniapp to use it, and [`planner.md`](../reference/go/planner.md#the-miniapp-owns-the-document) records
what its prelude does with the boundary.

## Why `shared` is not wired yet

The plan was an import map: the shell publishes React at a stable URL, miniapps mark it external, both
resolve to one instance. **That is blocked by the toolchain, not by configuration.** React 19 ships
CommonJS only, and Vite 8's bundler refuses to externalise it — `Dynamic require of "react" is not
supported`, then, with only `react` external, `Calling require for "react" in an environment that
doesn't expose the require function`. Two attempts, both failing at runtime on a device with a blank
screen and no useful message in the build log.

So `shared` miniapps currently report that they need the shared superapp rather than mounting a blank frame.
Unblocking it means one of: a bundler that can externalise CJS, a CJS→ESM build of React kept in step
with upgrades, or accepting that every miniapp carries its own React and is therefore isolated by
definition. The third is where the evidence points.

## Two findings that only appeared on a second device

**Ed25519 is not universally available in WebCrypto.** The Pixel's Vanadium has it; the emulator's
WebView answers `Unrecognized name`. The old verification caught that and returned `false`, so the app
told the person their miniapp's "signature does not match" — blaming the miniapp for the superapp's shortcoming.
Verification now uses a pure implementation (`@noble/ed25519`, the same family the sync protocol
already depends on), so there is no such gap. **Test cryptographic primitives on more than one WebView
before claiming them.**

**The manifest has to be written to disk, not just read from the archive.** Install wrote the payload
files and skipped `miniapp.json`, so a miniapp installed fine, appeared in memory, and vanished on the next
launch because discovery had nothing to read. `writeFile` also rejects a plain string — it wants base64 —
so text goes through one symmetric helper rather than two assumptions.

## Three things that will bite later

**1. ESM caches modules by URL.** Reinstalling a miniapp at the same path serves the old module — the
dynamic `import()` returns the cached instance. Found by hitting it: an updated `index.js` at an
unchanged URL kept returning the previous exports. Version directories handle upgrades, but a
same-version reinstall needs a cache-busting query built from the manifest hash. The loader should use
`?v=<short-hash>` rather than relying on the path alone.

**2. Two Reacts would break every hook.** A miniapp that bundles its own React, mounted in the shell's
document, is two React instances and an "invalid hook call" at the first `useState`. There are two honest
answers and they are the same fork as the isolation question:

- **Import map.** The shell publishes React and ReactDOM at stable URLs; miniapps mark both external. One
  React, and miniapps stay in the shell's document.
- **Own WebView per miniapp.** Each miniapp gets its own document and its own React. This is closer to what
  WeChat does — it gives each mini program its own thread and its own copy of the runtime — and it also
  removes the Tailwind preflight collision, the shared-heap out-of-memory risk and the CSS bleed, at the
  cost of a page life per switch.

The second is the shape Canvas needs, and it is why the isolation spike is not optional. **Not decided
here**, because it changes how every miniapp is built.

**3. The key is the trust boundary.** `SUITE_MINIAPP_PUBLIC_KEY` in `packages/miniapp/src/pinnedKey.ts` is
pinned and never fetched: a feed that could hand over a new key has handed over the app.
`MINIAPP_PUBLIC_KEY` in `superapps/go/src/superapp/miniapps.ts` only re-exports it, because a second copy is a second
trust root, and a rotation edits the shared pin and rebuilds every miniapp. The value in the repository
today is a **development key** that exists so the pipeline could be exercised before there is a release
process. The release key replaces it in the same change that signs miniapps in CI, and its private half
never enters this repository.

## What a miniapp may not do

- Name a file outside itself. `.`/`..`, absolute paths, backslashes and control characters are refused
  by `isSafeMiniappPath`, a path that appears twice is refused, a symlink or other non-regular entry is
  refused, and an `entry` the manifest does not list is refused too.
- Carry a file the manifest does not list, or omit one it does. Both are refused before anything is
  written, and the installed directory is checked against the manifest again on every load.
- Claim a contract the superapp does not implement. `contractVersion` and `minimumSuperappVersion` produce a
  sentence a person can act on, not a crash at the first missing method.
- Arrive without a signature. An unsigned or damaged miniapp is refused whole; the installed version stays.
- Reach the network it did not declare. A miniapp without the `network` capability must ship a
  Content-Security-Policy of its own with `default-src 'self'` and `connect-src 'none'` (or `'self'`,
  which Loro needs to fetch its own `.wasm`). The install refuses it otherwise.

## The one capability a policy can enforce

`network` was described as advisory for a year on the reasoning that the superapp cannot stop a same-origin miniapp
from calling `fetch`. That was true and beside the point: **a document's own CSP is enforced by the browser
whatever origin it shares.** So the superapp does not have to block the request — it refuses to install a miniapp
that has not blocked it for itself, and because every file is hash-checked against the manifest, what was
checked at install is what runs.

Measured on the emulator:

| Check                                                      | Result                                                                                                |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `fetch('./miniapp.json')` from inside the miniapp            | **200** — same-origin, which is how the wasm loads                                                    |
| `fetch('https://example.com/beacon')` from inside the miniapp | refused, with `securitypolicyviolation` naming `violatedDirective: "connect-src"` and the blocked URI |

Two details that cost time and are worth keeping:

- **`connect-src 'none'` blanks the frame for a Loro miniapp.** wasm-bindgen loads its `.wasm` with `fetch()`,
  and that is same-origin traffic. `'self'` is the correct value: it permits the miniapp's own assets and
  cannot reach a remote origin.
- **`default-src` is not optional.** The other fetch directives inherit from it, so without it
  `<img src="https://elsewhere/?d=…">` is an exfiltration channel that `connect-src` never sees.

## Still open

| Item                  | Why it is open                                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------- |
| React sharing         | import map or per-miniapp WebView — decided with the isolation spike                                              |
| Miniapp updates          | async download, apply on next open, fall back to the installed version                                         |
| Preload               | prefetch on long-press, wifi-only                                                                              |
| Cross-miniapp imports    | the packer should fail the build when one miniapp imports another                                                 |
| Catalogue on a device | the index and archive paths are unit-tested; a phone still needs a signed index and one install walked through |
