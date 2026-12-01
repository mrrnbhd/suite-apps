---
name: suite-pack
description: Change the Suite pack contract or host. Use for pack manifests, capabilities, signing, publisher trust, catalogue, .suitepack archives, pack host views, or the Go container.
---

# Pack contract and host

A pack is a signed web bundle with a manifest. The host verifies the publisher key and every file
hash, gives the pack its own origin and session, and enforces the declared capabilities. The host
carries bytes and never parses a document. Read `docs/spec/superapp.md`,
`docs/spec/ledger.md`, and `docs/reference/decisions.md` before changing behaviour.

## Boundaries

| Package / app | Owns | Must not |
| --- | --- | --- |
| `packages/pack` | manifest, capabilities, canonical bytes, Ed25519 verify, pinned keys, trust | import Electron or Node |
| `packages/pack-host` | archive reader/writer, scoped files, locks, backups | import Electron |
| `packages/pack-runtime` | pack-side services, `window.suite` contract, `createPackHost` | carry host policy |
| `hosts/desk` | desktop host: views, sessions, consent, documents, catalogue | parse a pack document |
| `hosts/go` | mobile container: iframe realm, frame transport, flush handshake | parse a document or learn a domain name |

## One artifact, two transports

There is one `format: "suite.pack"` and one canonical byte form. Both hosts verify the manifest with
`@suite/pack`, so a pack built once installs on either:

- `hosts/desk` supplies `window.suite` from its contextBridge preload.
- `hosts/go` writes a host wrapper beside the verified entry and installs `window.suite` from
  `@suite/pack-runtime` over `suite.frame.v1` before the pack's first script.

Go defaults `independent` when the shared manifest omits it, as it already defaults `isolation`;
`hosts/go/packages/go/src/pack.ts` keeps only the Go-specific fields and checks. The hosts differ in
the capabilities they serve (`relay` is desktop-only) and in their chrome, never in the manifest. The
golden vector covers the shared canonical shape.

## Change checklist

- Capability is in the closed vocabulary; unknown fields and unknown capabilities are refused.
- Publisher trust is checked before signature verification; fingerprint is the SHA-256 of the raw
  key. A rotation or revocation path must not bypass the pin.
- Canonical bytes: fixed field order, absent optionals omitted (never `null`), deterministic sorts.
- Duplicate JSON keys are refused before `JSON.parse` at the host entry point, not only in the
  parser helper.
- File set and every size/hash are verified on install **and** on every load. Reject extra files.
- Origin and session are per pack on desktop; navigation, `window.open`, downloads, and permissions
  are denied; `contextIsolation` and `sandbox` stay on; no `nodeIntegration`.
- A capability is checked per call and by the resolved sender, not once at open. Missing capability
  is a refusal, not an empty success.
- Document and external-file handles are opaque tokens. Absolute paths stay in main.
- Network is enforced by the host, not only parsed from the manifest.

## Verification

- Unit tests in `packages/pack` and `packages/pack-host`.
- The golden vector: `mise exec -- node --test scripts/spec.test.mjs scripts/spec-golden.test.mjs`.
- A signed pack round-trip through the pack script with an ephemeral key.
- The owning gate row. A spec change updates `docs/spec/superapp.md`, `docs/spec/ledger.md`, and the
  golden fixture in the same change.
