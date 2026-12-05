# Changelog

Written for people, not commits: what you can do now that you could not before, and what changed
underneath enough to matter.

Versions here are Chat's own, from `miniapps/chat/package.json`.

## [0.1.0] - 2026-12-05

### Added

- **Pair a second device.** Chat has a Pair surface with this installation's friend code, friend
  link and QR, a contact list, a one-use invitation, and a field that accepts an invitation link.
  Adding a contact never creates a workspace; an invitation is verified before its workspace id is
  adopted, and a refused or expired link leaves the device where it was.
- **Configure a relay.** The Relay surface takes an address and a certificate pin, connects and
  disconnects, and shows the same offline, connecting, synced and gap state as the header pill. Chat
  runs with no relay configured and says that it is local only.
- **Keep a copy.** The Files surface exports the open conversation as plaintext
  `suite.chat.conversation` JSON and imports one back as a new conversation. Import checks the whole
  file, caps it at 100 MB and leaves the open conversation untouched on refusal.

### Changed

- **Chat asks for the `files` capability.** Its identity, contacts, workspace id, cursor and pending
  join are kept in the miniapp's scoped files, and the person-consented picker handles export and
  import. The grant never reaches an arbitrary path or the documents service.
- **At rest is still plaintext in this build.** The minimal envelope v2 module exists, but Chat does
  not supply a workspace key yet, so the conversation, identity private key, contacts and workspace id
  live in the superapp's scoped plaintext store.
