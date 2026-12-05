---
audience: user
---

# Chat

Chat is the first miniapp built on the new contract. It is a two-member text conversation designed
for groups: it opens and sends offline, syncs through a relay when one is available, and never
depends on the relay for correctness.

Chat has not shipped yet. There is no archive to install and no document format to open. The page
lands here so the handbook has one place for it when the first build is signed (#632).

When it ships, a conversation is one `.suite.chat.conversation` document and the grant unit. Messages
are sealed with MLS, the relay stores ciphertext, and every device in the conversation holds the same
encrypted workspace. Pairing uses the friend code and invitation from [Suite sync](../../spec/superapp.md).

Read the [superapp specification](../../spec/superapp.md) for the contract Chat is built against, and
[Sync](../sync-two-devices.md) for the relay a person runs.
