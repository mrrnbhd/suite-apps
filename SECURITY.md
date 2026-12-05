# Security policy

## Supported state

Suite is pre-1.0: Suite Desk is alpha and Suite Go is v0. There is no long-term support window; the
newest published build of a maintained surface, and the branch it was cut from, is what gets fixes.
An older build is expected to be replaced, not patched; a retired app keeps the artifact it last
published.

A miniapp is signed data, and the superapp treats it as untrusted even after verification. The superapp checks
the manifest signature and every listed file hash against the pinned key before a miniapp is installed
and run; the miniapp's renderer gets no Node, no `nodeIntegration` and its own session. An unsigned
directory miniapp requires `SUITE_DESK_DEV_MINIAPPS=1` in an unpackaged checkout; a packaged build ignores
the switch.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting: open the repository's **Security** tab and choose
**Report a vulnerability**, or use
[the private advisory form](https://github.com/mrrnbhd/suite-apps/security/advisories/new). The
advisory is visible to the maintainers, not the public. Do not open a public issue with a working
exploit.

Include the build and platform, what you did, what happened, and what you expected, with the
smallest reproduction you can. A proof of concept against your own instance is ideal; do not test
against an instance you do not own.

There is no bug bounty. We aim to acknowledge a report within three working days, and publish a fix,
mitigation or advisory when one exists. GitHub's form is the only private channel today; once mail
on the project domain is live, an email address will replace the form and this page will name it.

## Scope: the superapp is the boundary, a miniapp is untrusted

The superapp is the trust boundary. The main process maps a sender's `webContents` to a miniapp and scopes
every document call by that mapping; a miniapp id in a request is ignored. A miniapp declares capabilities
and the superapp refuses one it does not implement, denies permissions wholesale, and keeps documents and
files as scoped bytes inside the miniapp's own roots.

- A miniapp that exceeds its declared capabilities, reads another miniapp's documents or files, reaches
  another origin, survives a failed verification, or reaches the network without `network` is a
  vulnerability.
- A miniapp that does what its declared capabilities allow is the capability model working, not a
  break.

## Where the detail lives

This page owns the reporting channel and the supported state. The threat models are per surface:

| Surface | Owner |
| --- | --- |
| Desktop superapp: miniapp isolation, files, network, install | [superapps/desk/SECURITY.md](superapps/desk/SECURITY.md) |
| Relay: ciphertext, membership, transport, accepted risk | [services/relay/SECURITY.md](services/relay/SECURITY.md) |

Go keeps its app-specific facts in [superapps/go/SECURITY.md](superapps/go/SECURITY.md). Canvas, Budget,
Help and Planner ship as miniapps, so the [desktop superapp](superapps/desk/SECURITY.md) owns their boundary.

## Out of scope

- A miniapp doing what its declared capabilities allow.
- A compromised superapp, or a Chromium escape. Miniapp isolation is capability-level inside one OS
  sandbox, not a separate OS sandbox per miniapp; a compromised superapp can read everything it brokers.
- A local actor who can already write the data directory, including a symlink race between a check
  and a read. A miniapp cannot create a symlink, so that actor is outside the boundary.
- A build you modified, a debug-signed artifact, or an unsigned development miniapp.
- Traffic dropping against a relay you run; the relay's page records it as accepted.

## Coordinated disclosure

Report privately and leave the details out of public issues until a fix, mitigation or advisory
exists. A superapp advisory is a release note, never a silent update. A miniapp advisory follows the
revocation rule in [Governance](docs/spec/governance.md): it blocks new installs and leaves the
person to disable or remove what is already installed.
