# `@suite/pack-runtime`

The pack-side view of the Suite host, and the runtime every pack shares.

The package has three halves:

- **Services.** `PackHost` in `src/services.ts` describes the host a pack sees: `files` (scoped files
  plus user-consented external handles), `documents` (the id-and-bytes store), `storage`, `relay`,
  `commands`, `notifications`, `theme`, `lifecycle`, the launch context, and `capabilities` /
  `supports` for asking what this host serves. These are types only.
- **Host.** `src/host.ts` turns one `PackTransport` into that `PackHost`: capability gating, the
  sentence a missing capability refuses with, the file-handle lifetime, and the lifecycle wiring.
  `src/transport.ts` is the boundary itself — a request channel plus the few facts a host can answer
  without one. A host supplies a transport; it does not reimplement the services.
- **Bridge.** `src/bridge.ts` owns the half every pack adapter repeated: the save debounce, the
  boundary flush, the write serialization and failure policy, notices, the shared sentences, the
  picker/import/export handle lifecycle, and disposal. A pack supplies only its app hooks: how to
  snapshot its document, its file codec, and anything app-specific such as a projection or an
  attachment store. It is exported as `@suite/pack-runtime/bridge` and from the package root.

`createPackHost(transport)` is what a bootstrap installs as `window.suite`; `installPackHost(host)`
does the assignment. No Electron, Node, Capacitor, DOM or React import lives in this package.

`createPackBridge` is parameterized by app hooks rather than by a second host. It is not a second
copy of an app: Canvas keeps its `.canvas` envelope and attachment store, Planner keeps its
`WorkspaceDocument` and reminder projection, and Budget keeps its library and snapshot policy.

`src/testing/fakeHost.ts` is the one in-memory host the three pack suites share. It is exported as
`@suite/pack-runtime/testing` and from the package root so a pack's `test/fakeHost.ts` can re-export
it instead of keeping a fourth copy.

`PackHost` is the shape of `window.suite`. Suite Desk supplies it from its contextBridge preload; Suite
Go builds it with `createPackHost` over the frame transport, which installs the same object before
the pack's own script runs. A capability a host does not serve is refused in a sentence, and a
surface below the capability line (a menu bar, a save destination, a document watch) is absent so a
pack can check for it. The capability table both hosts compare against lives in
`@suite/pack/platforms`; `relay` is desktop-only and Go says so by leaving it out.

A pack imports the types and the bridge; it never imports Electron, Node or a host implementation.
The bridge touches the DOM only through the page's own `visibilitychange` and `pagehide` events when
a host asks for those boundaries.
