---
audience: user
---

# Chat

Chat is the first miniapp built on the new contract. It is a two-member text conversation designed
for groups: it opens and sends offline, syncs through a relay when one is available, and never
depends on the relay for correctness.

Chat has not shipped yet. The source slice in this tree defines the `suite.chat.conversation` document,
opens, saves, exports and re-imports it through the miniapp runtime, pairs with the existing friend code,
and moves MLS-sealed frames through a local relay with reconnect and backfill. At rest, a conversation can
be written in the minimal encrypted envelope v2; the full encrypted workspace (#593) and the conversation
surface are still to come.

When it ships, a conversation is one `.suite.chat.conversation` document and the grant unit. Messages
are sealed with MLS, the relay stores ciphertext, and every device in the conversation holds the same
encrypted workspace. Pairing uses the friend code and invitation from [Suite sync](../../spec/superapp.md).

Read the [superapp specification](../../spec/superapp.md) for the contract Chat is built against, and
[Sync](../sync-two-devices.md) for the relay a person runs.
