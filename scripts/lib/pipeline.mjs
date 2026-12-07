/**
 * The gate's project order, shared with affected selection.
 *
 * One list owns both "what a full gate runs" and "how a changed project maps to
 * a row", so a new project cannot join the gate and be invisible to CI. `dir` is the
 * workspace project's directory; `repo` stays the short name every command and
 * workflow uses. `pack` marks the rows that ship a signed miniapp, so the gate
 * builds, verifies and installs that archive after the row's own checks pass;
 * `miniapp` names an extra miniapp build package a row also runs; `e2e` marks
 * the rows whose browser/desktop suite the gate can run; `desktop` marks the
 * Electron apps that produce a Playwright Proof of Changes block.
 *
 * spec: C4.2
 */
export const PIPELINE = [
  // The shared component base is not an app, but it owns a check the gate must run: its
  // stories are the accessibility contract, and they only prove anything when axe fails them.
  { repo: "ui", package: "@suite/ui", dir: "packages/ui" },
  // The design studio is a dev-only Vite surface. It reads the component base from source so
  // Live can accept a variant there, and it renders the token matrix, so its own row runs after
  // the component base has been proved.
  { repo: "studio", package: "@suite/studio", dir: "studio" },
  { repo: "sync", package: "@suite/sync-server", dir: "services/relay" },
  // The superapp. It depends on the shared Electron policy and theme, not on any app.
  { repo: "desk", package: "@suite/desk", dir: "superapps/desk", desktop: true, e2e: true },
  // Chat is the first miniapp on the refactored contract. Its two-instance relay
  // harness runs in the package suite, not the gate e2e handler, so the row stays
  // out of the browser e2e matrix until that suite moves behind the same seam.
  // Desk's @proof suite is the one real browser path the gate runs today.
  { repo: "chat", package: "@suite/chat", dir: "miniapps/chat", pack: true },
  // Help's shell is retired: the signed miniapp is the app and the only build.
  { repo: "help", package: "@suite/help", dir: "miniapps/help", pack: true },
  // Canvas's shell is retired: the signed miniapp is the app and the only build.
  { repo: "canvas", package: "@suite/canvas", dir: "miniapps/canvas", pack: true },
  // Planner's shell is retired: the signed miniapp is the app and the only build. Its surface has
  // no browser path of its own: the pack is exercised by its own jsdom suite and by the workbench
  // stories under axe in `@suite/ui`, so this row runs no e2e suite rather than a second copy.
  { repo: "planner", package: "@suite/planner", dir: "miniapps/planner", pack: true },
  // Budget's shell is retired: the signed miniapp is the app and the only build. It has
  // no browser e2e path of its own; the workbench stories in @suite/ui render every
  // screen under axe, and the pack render test drives open, edit, export and re-import.
  { repo: "budget", package: "@suite/budget", dir: "miniapps/budget", pack: true },
  { repo: "go", package: "@suite/go", dir: "superapps/go" },
];
