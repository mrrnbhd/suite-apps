---
audience: developer
---

# Decisions

These are the rules that shape Suite Go: the two boundaries the container keeps, how packs install
and run, how identity and consent work, and what the chrome shares with Suite Desk.

- The container never reads a document. It carries bytes and a name; `.canvas`, `.planner` and
  `.budget` belong to their apps.
- The container never learns a domain. It routes on what a module declares. There is no
  `if (module.id === "planner")` in the shell.
- A pack declares its capabilities; the host enforces them. A capability Go does not serve is a
  refusal at install and at load, named in the sentence, not a pack that half-works.
- The catalogue is the desktop's operator-signed index, verified by the shared `@suite/pack`
  verifier against a pinned operator key. Go does not have a second catalogue format or a second
  install source.
- Isolation is a document boundary, not a browser origin. Capacitor serves every pack from one origin.
- A pack's files are host-owned, one root per `(publisher, pack)`, with relative paths only. The rules
  are the desktop's, imported from `@suite/pack-host/files/core`; the WebView enforces them over
  Capacitor's Filesystem plugin because the Node-backed `PackFileStore` cannot be bundled. The frame
  bridge maps the frame to its own manifest, and no request carries a root.
- Each pack carries its own React and Loro. There is no shared runtime.
- A module registers once per mount and disposes on leave. `disposeAll` survives a module that throws.
- Sync is an event, not a background service. The seam is designed; no transport ships.
- Waking a sleeping device is reserved, not built. Collaboration is a session.
- A reference is data. A schema bump is a migration.
- A pack's identity is derived per `(publisher id, pack id)` under `suite/pack-identity/v1`, never the
  device key. A pack gets the public half and a sign call scoped to its own data; relay frames, role
  records and membership changes are refused before Ed25519.
- Consent is one record keyed by `(publisher, pack, version, capability)`. A denial is remembered and
  only the person clears it from Settings → Apps. A `network` pack carries a non-empty exact-origin
  allowlist; an empty one is a refusal, not unlimited access. The rules are in
  `@suite/host-policy`, the same module Desk runs; this host keeps the shell's key, its warning
  prefix and its copy.
- Document bytes cross the frame as `Uint8Array` with a bound, not base64. File payloads keep their own
  encoding; the document path must not grow a string form for the container to inspect.
- One app hosts the three domains, with the domain boundaries as hard as they are on the desktop.
- The superapp chrome is `@suite/ui/chrome`, not a Go copy. Tabs, the one host bar, the picker, the
  library, Settings, the Command Surface and the Screen surface are the same components Desk mounts;
  this host supplies the state and the callbacks.
- Home is a host-owned `@suite/screens` Screen with the same Home role Desk gives it. The Screen set is
  the host's own data: a few `.loro` snapshots in the shell's key-value store, never a pack document.
  An unknown widget stays in the document and is drawn as unknown.
- Capture has one path, the Command Surface. There is no second composer inside a pack frame.
- Legibility is a size axis, not a density. At tablet width (834–1199 CSS px) the shell root and each
  pack frame root publish `data-legibility="tablet"` and the shared type and control floor; a phone and
  a desktop keep `"default"`. Density still only changes room.
