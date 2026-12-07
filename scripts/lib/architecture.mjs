/**
 * The package direction from #630, as code.
 *
 * Apps depend on runtimes and contracts. Runtimes depend on contracts.
 * Contracts depend on `effect` only. UI reads contracts and theme; theme reads
 * nothing. No app imports another app, and no app, runtime or UI reaches a
 * superapp service except through the declared exception list.
 *
 * Existing edges that predate the rule are listed in `ARCHITECTURE_DEBT` rather
 * than silently allowed. Each one names its owner and an expiry, so paying the
 * debt down is a deletion here, and letting it run past the date is a failure.
 */

export const ARCHITECTURE_DEBT = [
  {
    from: "@suite/superapp-runtime",
    to: "@suite/miniapp-runtime",
    reason:
      "The superapp runtime still reads the miniapp replica types directly; the Chat port moves those types to @suite/miniapp.",
    owner: "@suite/superapp-runtime",
    expires: "2027-06-01",
  },
  {
    from: "@suite/ui",
    to: "@suite/miniapp-runtime",
    reason:
      "The chrome components still import miniapp runtime types; the component kit moves them behind @suite/miniapp before Chat ships.",
    owner: "@suite/ui",
    expires: "2027-06-01",
  },
  {
    from: "@suite/desk",
    to: "@suite/sync-server",
    reason:
      "Desk supervises the embedded relay until relay supervision moves into @suite/superapp-runtime (#630).",
    owner: "@suite/desk",
    expires: "2027-06-01",
  },
];

const ALLOWED = {
  app: new Set(["contract", "runtime", "ui", "theme"]),
  runtime: new Set(["contract"]),
  contract: new Set(),
  ui: new Set(["contract", "theme"]),
  theme: new Set(),
  service: new Set(["contract", "runtime", "ui", "theme", "service"]),
};

/** The architectural kind of a workspace project, from its path. */
export function projectKind(dir) {
  if (dir.startsWith("superapps/") || dir.startsWith("miniapps/") || dir === "site") return "app";
  // The design studio is a dev-only surface but an app by dependency direction: it reads the
  // component base and the theme, and it is not a shared package.
  if (dir === "studio") return "app";
  if (dir.startsWith("services/")) return "service";
  if (dir === "packages/miniapp" || dir === "packages/sync") return "contract";
  if (dir === "packages/miniapp-runtime" || dir === "packages/superapp-runtime") return "runtime";
  if (dir === "packages/ui") return "ui";
  if (dir === "packages/theme") return "theme";
  return "other";
}

/** Whether a direct workspace edge is allowed by the package direction. */
export function edgeAllowed(fromKind, toKind, from, to, debt = ARCHITECTURE_DEBT) {
  if (ALLOWED[fromKind]?.has(toKind) === true) return { allowed: true, debt: null };
  const exception = debt.find((entry) => entry.from === from && entry.to === to);
  if (exception === undefined) return { allowed: false, debt: null };
  const expired = exception.expires < new Date().toISOString().slice(0, 10);
  return { allowed: !expired, debt: exception, expired };
}

/**
 * Every package edge that the direction forbids.
 *
 * A dependency on a name that is not a workspace project is not examined: it is
 * an external package, not an app-to-app edge.
 */
export function inspectProjectEdges(projects, debt = ARCHITECTURE_DEBT) {
  const byName = new Map(projects.map((project) => [project.name, project]));
  const violations = [];
  const used = [];

  for (const project of projects) {
    const fromKind = projectKind(project.dir);
    for (const dependency of project.dependencies) {
      const target = byName.get(dependency);
      if (target === undefined) continue;
      const toKind = projectKind(target.dir);
      const result = edgeAllowed(fromKind, toKind, project.name, target.name, debt);
      if (!result.allowed) {
        violations.push({
          rule: "package-direction",
          from: project.name,
          to: target.name,
          detail:
            result.expired === true
              ? `exception expired ${result.debt?.expires}`
              : "forbidden edge",
        });
      } else if (result.debt !== null) {
        used.push(result.debt);
      }
    }
  }

  return { violations, used };
}
