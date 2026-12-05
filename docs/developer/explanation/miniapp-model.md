---
audience: developer
---

# The miniapp model

Suite's superapp model — one container that opens packaged apps — follows the W3C MiniApp model that
WeChat popularised. The standard describes the model directly; a product documents whatever it
happened to ship.

## What the standard defines

The [W3C MiniApp Standardization White Paper](https://www.w3.org/TR/miniapp-white-paper/) describes a
mobile application format that is packaged rather than installed, and hosted by a super app or an
operating system. Four mechanisms matter here:

- **A packaged app.** A MiniApp is a ZIP archive with a configuration document at the root, page
  scripts and styles, media, and optional signature. Nothing is fetched on launch after the first
  download.
- **A manifest.** The MiniApp manifest extends the Web App Manifest with `app_id`, `version`,
  `platform_version`, `device_type`, `pages`, `req_permissions`, `widgets`, `color_scheme` and
  `window`. `req_permissions` is the capability declaration.
- **A logic/view split.** The view layer renders; the logic layer runs in a JavaScript worker. The
  paper's own summary is that "the rendering can be considered stateless, and all the states will be
  stored in the worker."
- **Single-instance, multi-entry.** One instance per app, reachable from a store, a search result, a
  QR code, a message or the superapp's own surfaces, with its state kept across entries. The white paper
  treats it as a core feature (§2.1.6).

WeChat adds product behaviour around that model: a superapp capsule that always offers a way out, a
miniapp header the app may take over without breaking superapp controls, a lifecycle that distinguishes
*suspended* from *destroyed*, and a three-tier capability model (platform review, per-scope user
authorisation, and domain allowlisting at the bridge). Some of those are WeChat policy rather than
standard; the white paper documents the capability tiers in its security and privacy section
(§6.1–6.4).

## What Suite borrows

| Mechanism | In Suite |
| --- | --- |
| Superapp plus downloaded miniapps | Suite Desk on the desktop and Suite Go on mobile |
| A manifest beside the executable | `suite.app.json` for desktop discovery; `miniapp.json` inside a `.suiteminiapp` for both superapps |
| Declared capabilities | Miniapp `capabilities`, enforced by the superapp; see [Go decisions](../reference/go/decisions.md) |
| One instance per app | The superapp keeps one running instance per container and opens tabs into it |
| Addressable app entry | `suite://<app>/<path>`; the old `/workspace/` form went with Start (#314) |
| A widget in a superapp surface | A descriptor a superapp renders on its dashboard; no app code runs in the superapp |
| A document boundary | The container never reads a document; `.canvas`, `.planner` and `.budget` belong to their apps |

## Where Suite differs

- **No mandatory review tier.** An optional signed catalogue is a profile: it recommends and shows
  provenance, but it never gates. Declared capabilities are enforced by the superapp; consent tiers and a
  network allowlist are the target in [the superapp spec](../../spec/superapp.md).
- **No hosted identity.** There is no account and no directory to look a person up in. A contact list
  is local to each app, and the relay stores neither it nor a friend code; [Status](../reference/status.md)
  owns what that exchange does today.
- **No shared runtime.** Each Loro-using miniapp carries its own React and Loro. A superapp-side document
  engine would force a second copy of the document, or a round trip per keystroke, because the editor
  binds to the DOM.
- **A widget is a descriptor, not a page.** The white paper has the superapp load a widget page over a URI
  and pass data in query parameters, so the widget shares the app's data access. Suite's superapp never
  reads a document, so the app declares fields and a typed capture action, the superapp renders them, and
  the app writes through its own document layer. [Widgets and
  Screens](../reference/decisions.md#widgets-and-screens) states that contract.
- **No per-miniapp origin on mobile.** The Go container serves miniapps from one origin, so isolation is a
  document boundary rather than a browser origin boundary.
- **Suspend and destroy are not separated yet.** Leaving a module disposes it. WeChat keeps a
  suspended module mounted and releases it later.
- **No silent data wake.** A push may signal, and opt-in background refresh may pull frames; a
  sleeping device is never woken to accept document data or a write.

## Where identity lives

Three superapp models answer "who is this person" differently:

| Model | How the app learns who the person is |
| --- | --- |
| [Local First Auth](https://antlerbrowser.com/local-first-auth-specification) | The superapp app injects `window.localFirstAuth` into the WebView and returns a signed JWT carrying a per-origin DID, a name and socials. |
| [webxdc](https://webxdc.org/docs/get_started.html) | The superapp messenger is the identity and the transport. A miniapp has no network and never sees a login. |
| Suite | Identity is `identity.miniapp` over the superapp bridge. The superapp holds the key and signs the miniapp's own data; the miniapp never holds a login, a device key or a root key. |

Suite takes the derivation from the first and the boundary from the second. A user-held root key would
derive a per-scope key deterministically, so the same person stays the same identity after a device
move while every other scope sees an unrelated key. What Suite refuses is the delivery: no injected
privileged global, no JWT to a backend, and no second manifest beside the signed one.
[Decisions](../reference/decisions.md#local-first-auth-take-the-derivation-not-the-protocol) records the
reasons.

## The desktop superapp

`superapps/desk` applies the same model on the desktop with one Electron superapp: a tab per miniapp, a custom
protocol origin per miniapp, a session partition per miniapp, and a scoped document API. It is the desktop
superapp and the way in; the apps are miniapps now, and their last Flatpaks remain installable.
[Decisions](../reference/decisions.md#desktop-superapp) records the direction, and
[the superapp's README](../../../superapps/desk/README.md) states what works.

## Reading

- [What Suite is](../../../PRODUCT.md) for the product overview.
- [Architecture](./architecture.md) for how the superapp and the apps relate today.

## Sources

The comparison above reads the [W3C MiniApp Standardization White
Paper]([https://www.w3.org/TR/miniapp-white-paper/](https://www.w3.org/TR/mini-app-white-paper/)) (§2.1.1 for the logic and view layers, §2.1.6 for
single-instance multi-entry, §6.1–6.4 for security and privacy), and WeChat's own framework,
operating-mechanism and update pages for packaging, lifecycle and updates. The identity section reads
two compared sources: Antler Browser's [Local First Auth
Specification](https://antlerbrowser.com/local-first-auth-specification) and the [webxdc
documentation](https://webxdc.org/docs/get_started.html).
