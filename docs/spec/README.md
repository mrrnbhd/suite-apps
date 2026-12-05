---
audience: developer
---

# Suite superapp specification

Status: **draft 0.1**. The normative text is [superapp.md](superapp.md), with the encrypted-workspace
format in [encryption.md](encryption.md); the machine-readable manifest is
[manifest.schema.json](manifest.schema.json); the catalogue index is
[catalogue.schema.json](catalogue.schema.json); the fixture corpus is [fixtures.json](fixtures.json);
what actually exists is [ledger.md](ledger.md). [AGENTS.md](AGENTS.md) is the reading order for an
agent.

This is the contract for a local-first superapp: a superapp that runs signed miniapps, keeps the user's
document on the user's device, and treats every server as an optional peer. It borrows the ergonomics
of the W3C MiniApp model and the guarantees of local-first software, and resolves the places where
they disagree.

It is also an explicit exception to "docs describe the tree as it is." The spec is a target; the
ledger is the evidence. Do not change a clause to match the code, and do not mark a clause implemented
without a test or a named gap.

## The model in one page

- A **superapp** installs, verifies, sandboxes and renders miniapps. It brokers capabilities, envelopes and
  document bytes; it never interprets an app document payload.
- A **miniapp** is a signed web bundle with a publisher, a manifest, capabilities, optional widgets and
  optional subpackages or add-on dependencies. It runs renderer-only, scoped by publisher and id.
- A **document** is a file the user owns, kept in the suite document layer on the device. The superapp
  owns the envelope, atomicity, lock and backup; the miniapp owns the schema, migrations and projections.
- A **blob** is miniapp-owned media or derived data. It is `asset`, `derived` or `cache`; `asset` is
  exported and backed up, `derived` is backed up, and `cache` is disposable.
- A **relay** is a cloud peer. It stores sealed frames, verifies what it can, and holds no document,
  key or truth.
- A **catalogue** is an optional signed index with review attestations. It recommends; it does not
  gate. Side-loading is always first-class.

## Where the papers disagree

| Question | W3C MiniApp | Local-first | This spec |
| --- | --- | --- | --- |
| Where authority lives | Platform | User's device | Device owns the document; the superapp is a broker |
| Identity | Platform account | No account | First-party pin + opt-in publishers; device → miniapp key → portable key |
| Distribution | Platform store and review | User control | Side-load first; an optional curated catalogue |
| Permissions | Developer approval + prompts | User agency | Manifest declaration + install/first-use/every-use/token consent |
| Widgets | Code in the superapp | Not specified | Declarative baseline; sandboxed code with a fallback |
| Add-ons | Silent auto-update | Signed bytes | Separately signed, pinned modules; no self-update |
| Data sharing | Platform APIs | No ambient access | Explicit handles; opt-in metadata index |
| Revocation | Platform can disable | Longevity | Signed advisory; blocks new installs, never silently disables |
| History | Platform keeps it | Branches and review | Full branch model over Loro forks, staged conformance |
| Servers | Required | Optional peers | Relay/backup; never document truth; distribution is separate |

A third paper, Antler Browser's *Local First Auth Specification*, is a comparison rather than a base.
It does not disagree with either paper here: it derives a per-origin key from a user-held root key with
HKDF-SHA256 and a domain-separated label, which is the shape this spec already uses for `identity.miniapp`
and the shape the portable key (S2.8) should take. It supplies no clause because its delivery — an
injected `window.localFirstAuth` object and a signed JWT for a website backend — is refused by S1.6
and S4.2. [Decisions](../developer/reference/decisions.md#local-first-auth-take-the-derivation-not-the-protocol)
owns the verdict.

## What the spec decides

- A miniapp is signed by a publisher key, hashed file by file, closed to unknown fields, and refused when
  a superapp does not implement a required capability.
- User documents go through a superapp-owned envelope; the miniapp owns the schema and runs migrations and
  projections. Miniapp-owned blobs are `asset`, `derived` or `cache`. An opt-in encrypted workspace
  writes envelope v2, whose payload is AES-256-GCM ciphertext under a wrapped workspace key.
- An encrypted workspace covers documents first, unlocks once per session, and pairs a passphrase with
  a one-time recovery kit. Migration encrypts in place and never leaves the superapp's plaintext original
  behind; exports stay plaintext, and the encrypted backup is the only encrypted copy of a document
  Suite writes.
- Sync is a workspace MLS group with per-document content keys. The relay verifies and orders signed
  records, keeps a content-free header index, and recovers a lagging device from a peer snapshot.
- A push is a signal, not data. Background refresh is opt-in; correctness never depends on it.
- Widgets are declarative by default. A sandboxed code widget must ship a fallback. Widget data is a
  projection, a scoped subset, or `full` by explicit grant.
- Native surfaces are declarative superapp components with a `web` or `none` fallback. There is no
  arbitrary native view.
- Branches are a first-class app-level model: private drafts, suggestions, shared branches, review and
  merge. A shared branch inherits the document's grants.
- Longevity is a test: export every user document and asset, install and run offline, and keep working
  with all servers off.

## Source map

| Fact | Owner |
| --- | --- |
| Normative superapp/miniapp/relay behavior | [superapp.md](superapp.md) |
| Encrypted envelope, keys, unlock, migration, vectors | [encryption.md](encryption.md) |
| Packaging, channels, signing, release | [delivery.md](delivery.md) |
| Pipeline, gates, merge queue, runners | [ci.md](ci.md) |
| Platform tiers and lifecycles | [platforms.md](platforms.md) |
| App, package and miniapp layout | [repo-structure.md](repo-structure.md) |
| Manifest fields and enums | [manifest.schema.json](manifest.schema.json) |
| Positive/negative examples | [fixtures.json](fixtures.json) |
| What exists | [ledger.md](ledger.md) and [status](../developer/reference/status.md) |
| Why a rule exists | [decisions](../developer/reference/decisions.md) and app decisions |
| Release channels and Flatpak | [channels](../developer/reference/channels.md) |
| App schema, UX and migration | the app's own `docs/` beside its code |
| Accessibility evidence | [WCAG map](../developer/reference/accessibility/wcag-22-map.md) |
| Golden signature vector | [golden/](golden/README.md) |
| Engineering style and gate | [standards.md](standards.md), app `AGENTS.md` |
| Governance, licensing, disclosure | [governance.md](governance.md) |

## How to read

1. [superapp.md](superapp.md) is normative for the product contract. Every rule has a stable ID
   (`S4.2`).
2. [encryption.md](encryption.md) is normative for the encrypted-workspace format, keys, unlock,
   migration and vectors behind S6.10 and S13.8–S13.11.
3. [delivery.md](delivery.md), [ci.md](ci.md), [platforms.md](platforms.md) and
   [repo-structure.md](repo-structure.md) own packaging, the pipeline, the platform matrix and the
   tree.
4. [manifest.schema.json](manifest.schema.json) is the machine-readable half; [fixtures.json](fixtures.json)
   is the minimum positive/negative corpus.
5. [ledger.md](ledger.md) maps every product clause to `implemented`, `partial`, `absent` or `future`.
6. `mise exec -- pnpm spec:check` checks the clause IDs, schema, fixtures and ledger coverage.

The normative bases are W3C, *MiniApp Standardization White Paper* v2 (2026), and Kleppmann et al.,
*Local-First Software: You Own Your Data, in spite of the Cloud* (Onward! 2019). Two further papers
are read as comparisons and add no clause: Antler Browser's [Local First Auth
Specification](https://antlerbrowser.com/local-first-auth-specification), which is CC BY-SA 4.0 and is
cited rather than incorporated, and the [webxdc](https://webxdc.org/docs/get_started.html)
documentation, which corroborates superapp-owned identity. Loro supplies the document primitives; its
version-control layer is app-level, not a branch API.
