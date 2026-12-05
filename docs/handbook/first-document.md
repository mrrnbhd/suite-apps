---
audience: user
---

# A first document

This walkthrough uses Canvas, the most developed app in the suite. It ends with a workspace containing a
card, a second board, and an exported copy.

## Install Canvas

Canvas ships as a miniapp, so install it from the superapp's catalogue:

1. Open Suite Desk and choose **Settings → Miniapps**.
2. Install **Suite Canvas** from the catalogue.

The last published `run.suite.canvas` Flatpak stays installable from the signed remote for anyone
who already has it; no new Canvas Flatpak build is published.

## Create a workspace

Canvas opens in its own tab. Choose **New workspace** and give it a name. The superapp creates a
`.canvas` document in its documents root, and that file is the document, not a cache.

The workspace opens on its first board.

## Add a card

Use the library dock at the bottom of the window:

1. Choose **New card** (or **Note** for a text card).
2. Type a title. The title is the card's identity on every board.
3. Add a sentence in the body.

The card now exists in the workspace. The board shows a placement of it; the card is not owned by the
board.

## Make a second board

1. Use the board tabs at the top and add a board.
2. Place the same card on the new board from the library.

Edit the card on either board. The other board shows the same edit, because both boards are views of
one card.

## Keep a copy

Open the workspace menu and export a readable copy, or copy the `.canvas` file itself. The file is
self-contained, including images used in cards.

## What you have

- One `.canvas` file you own.
- Two boards that show the same card.
- A readable export or a copy that can be restored.

[Back up and restore](./back-up-and-restore.md) covers the copy in more detail, and
[Sync two devices](./sync-two-devices.md) adds a second machine.
