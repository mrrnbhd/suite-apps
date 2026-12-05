---
audience: user
---

# Install, update and remove apps

Suite Desk is the desktop host and the way in. [Install the host](../../superapps/desk/README.md#install-as-a-flatpak)
once, then install, update, remove and reinstall packs from its catalogue. A `.suitepack` file still
installs on its own. [The host's README](../../superapps/desk/README.md#installing-updating-and-removing-a-pack)
owns that lifecycle, and neither the host nor an app edits a document.

Canvas, Planner, Budget and Help have retired their shells and their packs are the install paths:
install **Suite Canvas**, **Suite Planner**, **Suite Budget** and **Suite Help** from the Desk
catalogue. Their last `run.suite.canvas`, `run.suite.planner`, `run.suite.budget` and
`run.suite.help` Flatpaks stay published for anyone who already has them; export from the last
`run.suite.budget` Flatpak to import a budget there. No new Canvas, Planner, Budget or Help app build
is made. Suite Start no longer exists (#314); its catalogue and Home moved into the host. Suite Sync
is retired as a shipped app (#315): the signed remote keeps its last published ref, but no new
`run.suite.sync` build is published and the tray app is not the target surface.

## Install the host

```sh
flatpak remote-add --user --if-not-exists --from suite https://flatpak.suite.run/suite.flatpakrepo
flatpak install --user suite run.suite.desk
```

Updates arrive through Flatpak: `flatpak update --user` replaces the deployment, and the host does not
check for or install its own update. From a checkout, `node scripts/flatpak.mjs --app desk` builds the
same unpacked tree into the local store.

## Install a pack

The catalogue is **Settings → Packs**, and the same installed-pack and catalogue widget can be added
to a Screen from **Edit**. Settings lists each app once, with the selected app's record beside it:
the publisher, key fingerprint, versions, capabilities and its **Install**, **Update**, **Reinstall**
or **Uninstall** actions. A refused entry stays visible with the sentence that explains it and cannot
be installed. A completed install leaves a short toast with **Details**, which opens that same
record; the full sentence is never repeated in the notice. A `.suitepack` file can also be opened on
its own. Removing a pack leaves its documents and files on disk until the person removes them.

## Install a retired Flatpak

Canvas now ships as a pack, so [install it from the Desk catalogue](#install-a-pack) like the other
apps. Its last signed deployment stays installable for anyone who already has it:

```sh
flatpak install --user suite run.suite.canvas
```

The signed remote is the same one the host uses. The app is retired from the Flatpak lane, so
`flatpak update --user` keeps the last artifact and no new Canvas Flatpak build is published.

Planner, Budget, Canvas and Help are separate: their packs are the install paths. [Install **Suite
Planner**, **Suite Budget**, **Suite Canvas** and **Suite Help** from the Desk
catalogue](#install-a-pack). Their last `run.suite.planner`, `run.suite.budget`, `run.suite.canvas`
and `run.suite.help` Flatpaks stay installable on the same remote for anyone who already has them;
Budget's is also the way to export an existing `Documents/Suite/Budget` document to a `.budget` file.
No new Planner, Budget, Canvas or Help Flatpak build is published.

```sh
flatpak install --user suite run.suite.planner
flatpak install --user suite run.suite.budget
flatpak install --user suite run.suite.help
```

## The relay

Suite Sync is no longer an app to install. The relay becomes a host capability (#315); until the host
runs it, a person runs the headless CLI from a checkout or from the last `run.suite.sync` ref the
signed remote keeps. There is no new build and no tray app:

```sh
node services/relay/dist/cli.js serve --host 127.0.0.1 --port 8787 --trust-all
```

The relay remains a separate trust boundary: it stores sealed frames, never a document.
[Leave a relay running](../operate/relay.md) is the operation guide.

## What happened to Suite Start

Suite Start was the legacy Flatpak hub. It has been removed; nothing in the repository reads its install
records or its Screen files, and no migration runs. Install the host and its packs instead. A person
who still has Start installed can remove it with `flatpak uninstall --user run.suite.start`; the
documents the retired apps wrote in `~/Documents/Suite` are untouched.

See [Channels](../operate/channels.md) for the form, the signed remote and who
updates it.
