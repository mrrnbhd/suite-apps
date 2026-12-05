---
audience: user
---

# Planner

Planner is a day planner. Capture a task in one line, give it a day, and keep the day within the
hours you actually have. A workspace holds tasks, days, projects, tags, notes and the capacity
setting.

A workspace is one `.planner` file in the superapp's document store, with one rolling backup beside
it. Two devices share that file through a relay you run, and the relay only carries sealed frames.

## Install

Install **Suite Planner** from the catalogue, or open a `.suiteminiapp` archive as a file. Planner
declares `documents`, `files`, `notifications` and `recents`, plus two optional capabilities:
`relay`, so a host that serves the opaque-frame transport can sync, and `commands`, so Desk's
Command Surface can capture without opening the app. A host that withholds either one still runs
the archive, with that surface missing.

Planner opens on Desk and Go. On Go the relay is not served, so the sync pill reads **Local only**
and the app is a single-device planner there.

## Your file

The superapp owns the file: the lock, the atomic write and the backup. Planner owns the document's
schema and its version. The current schema is version 3; a version 1 or 2 file is upgraded when you
open it, not when you copy it. A file from a newer Planner is refused with both version numbers in
the sentence rather than opened and overwritten.

The file is not encrypted. Anyone who has it can read it, so use disk encryption if the machine is
shared. Export a copy before you change machines or uninstall the superapp:
[Back up and restore](../back-up-and-restore.md) covers the copy and the backup bundle.

## Capture

The capture line understands a small grammar, and every token it recognises is removed from the
title:

| Token | Meaning | Example |
| --- | --- | --- |
| `today`, `tomorrow`, `yesterday` | a day | `Call Sam tomorrow` |
| a weekday | the next one | `Review friday` |
| `yyyy-mm-dd` | that day | `Ship 2026-12-18` |
| `9:30`, `2pm` | a time, which implies today | `Standup 9:30` |
| `#name` | a project | `Draft #Planner` |
| `@name` | a tag | `Review @deep-work` |
| `!1` … `!3` | priority | `Fix the export !1` |
| `~30m`, `~1.5h` | an estimate | `Write the page ~45m` |

The wording stays in the title when it is not one of those tokens: `Fix the 404 page` keeps its
`404`. Press Ctrl+N or Cmd+N to jump to the capture line from anywhere in the app.

## Screens

- **Today** is the day plan: the capacity meter, the rows you can complete, the overdue list and the
  completed rows folded underneath.
- **Week** is seven day plans with carry-over. A task can be dragged to another day, or moved with
  Alt+Left and Alt+Right from the keyboard.
- **Inbox** is captured work before it has a day.
- **Upcoming** groups the days after today.
- **Projects** and **Tags** are the outcomes and labels tasks point at.
- **Rituals** holds the day's intention, its plan and its shutdown note.
- **Focus** runs one timed session and lists the finished ones.
- **Task detail** opens over the day or the inbox, with the estimate, due time, reminder, recurrence,
  checklist and the rich note editor.

## Sync through a relay

Sync is opt-in and needs a relay you run; [Leave a relay running](../../developer/how-to/leave-a-relay-running.md)
starts one. [Sync two devices](../sync-two-devices.md) has the pairing steps in full. On the first device, open the sync dialog, enter `ws://127.0.0.1:8787/sync` and choose
**Share this workspace**. Make an invitation and give the link to the second device. The second
device opens a copy of the same `.planner` file, adds the first device's friend code in Contacts,
then pastes the invitation. It shows **Waiting** until the first device lets it in.

A `wss://` relay needs its SHA-256 certificate fingerprint typed in. A `ws://` relay is only for
this machine. The relay stores sealed frames and the signed membership records it needs to admit
them; it holds no key and cannot read a task, a note or a title.

If the relay restarts, each device asks for the frames after the last one it applied, and the relay
replays them. If you stay away longer than the relay keeps changes, the missed frames can no longer
arrive through it: Planner says so rather than pretend the workspace is current. Copy the file from
a device that has it, then join again.

## Offline

Every edit is local first. Planner writes the file at a durability boundary, so closing the window
or losing the foreground saves the work. A relay that stops answering leaves the app usable: the
sync pill reads **Relay asleep**, the work stays on the device, and Planner tries again. The
superapp schedules reminders, so they still fire while the relay is down.

## What Planner refuses to do

Planner does not have an account, a hosted service, telemetry or a sync without a relay you chose.
It does not read the network, convert time zones, or share a workspace with anyone you have not
added as a contact. It does not store view state in the document, so scrolling, selecting and the
open dialog are not part of the file you copy.

It also refuses a file it cannot read: a newer schema, a broken snapshot or a file that is not a
Planner workspace is a sentence in the app, not a partial open.

The [Planner miniapp source](../../../miniapps/planner/pack/README.md) owns the feature list and the
development commands. [Planner in Suite Go](../../developer/reference/go/planner.md) records the
phone build.
