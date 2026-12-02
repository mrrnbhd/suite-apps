---
audience: developer
---

# Planner inside Suite Go

This page records where Planner stands inside Suite Go: the one build both hosts install, how the
pack owns its document and its layout, and what remains before it ships.

Planner is the first real domain pack, and it is also the proof that one artifact is enough. The
renderer and its bridge are built once from `packs/planner`; Suite Desk and Suite Go install the same
signed `.suitepack`. There is no second, Go-only build of Planner, and no Planner code in this
checkout.

## One build, two hosts

```sh
mise exec -- pnpm planner:pack            # renderer + bridge prelude + signed artifact
mise exec -- pnpm --filter @suite/planner-pack build   # prove the renderer still builds
```

`packs/planner/pack/vite.config.ts` writes `packs/planner/.dev/pack`; `scripts/planner-pack.mjs`
signs that directory. The pack's `index.html` loads one module, `src/main.ts`, which installs
`window.suitePlanner` from the host's `window.suite` before it imports the renderer.

On Desk, `window.suite` is the contextBridge preload. On Go, the shell writes a host wrapper
(`__suite-host.html`) beside the verified entry and loads it through the same
`/_capacitor_file_/` URL. The wrapper puts `pack-bootstrap.js` ahead of the pack's first script; the
bootstrap installs `window.suite` over `suite.frame.v1` before the renderer's first line. The
verified entry itself is not edited, so its digest and its Content-Security-Policy still hold.

## The renderer builds as a web bundle

The renderer is built directly from `packs/planner/pack/src/renderer`. It is a plain Vite app — no
Node builtins, no Electron import, and its only machine access is `window.suitePlanner` inside
`bootDocument()`.

Two settings are needed and are worth remembering:

- the build output and Vite's cache live outside `pack/`, because `pack/` is source;
- `vite-plugin-wasm` resolves `loro-crdt`'s `.wasm`, and `optimizeDeps.exclude` keeps it from being
  pre-bundled and losing its URL.

## The first document

`bootDocument()` calls `bridge.loadSnapshot()`. `fromSnapshot` expects a **schema-initialised**
snapshot — meta and settings written by `WorkspaceDocument.create()` in `@suite/planner-core`. An
empty or raw `new LoroDoc()` snapshot is not enough, and a bridge that hands one over produces an app
that throws on first open.

`packages/planner-core/src/ports.ts` declares `loadSnapshot(): Promise<Uint8Array | null>`, and
`bootDocument()` calls `WorkspaceDocument.create()` when it receives `null`. So:

1. No `.planner` seed is committed anywhere. The container carries no domain artifact, so nothing goes
   stale when Planner's schema moves.
2. There is no first-run special case. **`DocumentStore.create()` returns `bytes: new Uint8Array(0)`**
   (`src/host/documents.ts`), so the rule is exact and testable: an empty payload means `null`, and
   Planner creates its own schema-initialised document.
3. This app keeps no dependency on Planner's source.

## The pack owns the document

Planner's bridge only offers `commit(update)`, and desktop main is what applies updates and writes
the file. A pack has no main, so the pack's bridge holds the `WorkspaceDocument`, applies each
update, and writes a **snapshot** at the durability boundaries: foreground loss, leaving the module,
and closing the app. Writing an _update_ as the whole file would corrupt the document; writing per
keystroke is the amplification the boundary refuses.

The shell cannot write a pack's document — that is the container's first rule — so it asks. A generic
`flush` control goes parent-to-pack on the frame protocol; the pack answers only after its handlers
settle, and `IsolatedModule` awaits that answer on leave. The control ids are negative so a reply
cannot be mistaken for a reply to one of the pack's own requests. See
[Domain packs](../../build-a-pack/on-mobile.md#the-durability-boundary).

## CSS isolation: own document

The Planner bundle ships Tailwind, whose preflight is global, so it cannot share the shell's document
without restyling the shell. Planner therefore mounts as an isolated pack in its own document, which
is also what makes the container stay domain-blind.

The built entry carries the pack's own CSP: `default-src 'self'` and `connect-src 'self'`. `'none'`
would blank the frame because Loro fetches its own wasm. The bridge prelude's wasm is emitted as a
file beside the module rather than inlined as a `data:` URL for the same reason. A pack that does not
declare `network` is refused at install unless its entry seals egress this way.

## Layout: the rail collapses below `md`

At 768 px and wider the shell keeps its three panes exactly as before. Below that, `Sidebar` is not
rendered and the same navigation rides in a drawer opened from a header button, so the day view takes
the full width; `DayCalendar` still appears only at `lg`. `legacy/planner/e2e/mobile-layout.spec.ts`
asserts, at 360, 390 and 430 px, that the rail takes no horizontal space and
`scrollWidth <= clientWidth`. `@suite/theme`'s density axis fixes control size, not layout, so this
breakpoint is still Planner's own.

## Install on Go

```sh
mise exec -- pnpm planner:pack    # the one artifact, from the repository root
mise exec -- pnpm android:install # the shell; install the pack from the catalogue or a file
```

The public half of the signing key is `SUITE_PACK_PUBLIC_KEY` in
`packages/pack/src/pinnedKey.ts`, the one pin every host imports; `PACK_PUBLIC_KEY` in
`hosts/go/src/host/packs.ts` only re-exports it. A rotation edits that shared pin and rebuilds every
pack — editing the re-export would reintroduce a second trust source. `pnpm keys status` says whether
the key on this machine agrees with the pin — a pack signed by any other key is refused on the device
as `untrusted`. [Manage signing keys](../../operate/keys.md) records where the private half
lives and how the next rotation works.

## Reminders

The renderer owns the schedule, because the renderer owns the schema: it derives the pending
reminders with `pendingReminders` in `@suite/planner-core` and hands them to the bridge through
`syncReminders`. The desktop preload does not implement that member, because its main process already
schedules from the document and can notify while the window is hidden.

In the pack, the bridge asks the container's `notifications` service — the `notifications`
capability — which passes each reminder to the phone's own alarm clock through
`@capacitor/local-notifications`. Two details make it behave: cancelling a reminder that is no longer
pending is what stops a completed or deleted task from still ringing, and a permission the person
denied comes back to the UI as a notice instead of silence. Past-due times are never scheduled; a
platform alarm handed a time in the past fires immediately.

The renderer records the first ask in `settings.notificationsAskedAt`, so a permission the person
revoked is reported rather than prompted for again on the next edit.

## Import and export

Import and export go through the host's `files` service. A picked file is a handle with a token the
pack never reads out; `importFile` copies it into the pack's own root, and a save handle writes into
the app's documents on Go or the destination the person chose on Desk. Neither side learns an
absolute path. The pack declares `documents`, `files`, `recents` and `notifications` in
`packs/planner/pack/manifest.json`, which both hosts read; `relay` and `commands` are optional, so
the same artifact installs on Go where they do not exist.
