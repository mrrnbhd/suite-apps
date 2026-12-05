import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { toId } from "storybook/internal/csf";
import { readCsf } from "storybook/internal/csf-tools";

/**
 * Build the workbench catalog from the stories themselves.
 *
 * Storybook already knows every story, but the library page needs the facets before Storybook
 * starts. This is a small static pass over the CSF files: no runtime addon, no hand-maintained
 * list, and `--check` fails the gate if the committed index drifts.
 *
 * Schema 2 records the story root beside the facets. The root is the first title segment and
 * owns the layer a story may declare: Components/ is primitive, Workbench/ is workbench or
 * pattern, Chrome/ is superapp, and Miniapps/ is surface. A miniapp story also declares the miniapp whose
 * title segment it sits under.
 */
const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, "..");
const repo = join(app, "..", "..");
const output = join(app, ".storybook", "stories.index.json");

const SKIP = new Set(["node_modules", "dist", "storybook-static", ".git"]);

/** The four story roots, their default layer and the explicit layers each may carry. */
const ROOTS = {
  Components: { layer: "layer:primitive", layers: ["layer:primitive"] },
  Workbench: { layer: "layer:workbench", layers: ["layer:workbench", "layer:pattern"] },
  Chrome: { layer: "layer:superapp", layers: ["layer:superapp"] },
  Miniapps: { layer: "layer:surface", layers: ["layer:surface"] },
};

/** Storybook mounts `.stories.ts` as well as `.stories.tsx`; the catalog has to see both. */
function isStoryFile(path) {
  return /\.stories\.(?:ts|tsx)$/u.test(path);
}

async function filesUnder(root, accept) {
  const found = [];
  async function walk(directory) {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP.has(entry.name)) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (accept(path)) found.push(path);
    }
  }
  await walk(root);
  return found;
}

function uniq(values) {
  return [...new Set(values)];
}

function facet(tags, prefix, fallback) {
  const hit = tags.find((tag) => tag.startsWith(`${prefix}:`));
  return hit ?? fallback;
}

function fail(where, message) {
  throw new Error(`${where}: ${message}`);
}

function rootOf(title, where) {
  const root = title.split("/")[0];
  if (!(root in ROOTS)) {
    fail(where, `"${title}" root "${root}" is not one of ${Object.keys(ROOTS).join(", ")}.`);
  }
  return root;
}

/**
 * An explicit layer must agree with the title root. An untagged story keeps the root's current
 * default so Components/ and Workbench/ stories do not have to change before they are migrated.
 */
function layerOf(title, tags, root, where) {
  const declared = tags.filter((tag) => tag.startsWith("layer:"));
  for (const tag of declared) {
    if (!ROOTS[root].layers.includes(tag)) {
      fail(
        where,
        `"${title}" is under ${root}/ but declares ${tag}; ${root}/ allows ${ROOTS[root].layers.join(" or ")}.`,
      );
    }
  }
  return declared[0] ?? ROOTS[root].layer;
}

/**
 * A miniapp story names the miniapp in its title and in its tags. The tag is what the Workbench
 * Library groups by, so a mismatch would file a surface under the wrong miniapp.
 */
function miniappOf(title, tags, root, where) {
  const declared = tags.filter((tag) => tag.startsWith("miniapp:"));
  if (root !== "Miniapps") return declared[0] ?? "miniapp:suite";

  const segments = title.split("/");
  const miniapp = segments[1]?.toLowerCase();
  if (!miniapp) fail(where, `"${title}" has no miniapp segment after "Miniapps/".`);

  const expected = `miniapp:${miniapp}`;
  if (declared.length === 0) {
    fail(where, `"${title}" must declare ${expected} to match its title segment.`);
  }
  for (const tag of declared) {
    if (tag !== expected) {
      fail(
        where,
        `"${title}" declares ${tag} but its title segment is "${segments[1]}" (expected ${expected}).`,
      );
    }
  }
  return expected;
}

async function build() {
  const storyFiles = [
    ...(await filesUnder(join(app, "src"), isStoryFile)),
    ...(await filesUnder(join(app, ".storybook", "workbench"), isStoryFile)),
    // A miniapp slice is the only miniapp code the workbench reads. Keep the glob narrow so Canvas's
    // existing story set is not pulled into the single instance by accident.
    ...(await filesUnder(
      join(repo, "miniapps"),
      (path) => isStoryFile(path) && path.split(/[\\/]/).includes("workbench"),
    )),
  ].sort();

  const stories = [];
  for (const file of storyFiles) {
    const where = relative(app, file);
    const csf = await readCsf(file, { makeTitle: (title) => title });
    csf.parse();
    const title = csf.meta?.title;
    if (typeof title !== "string") {
      console.warn(`${where} has no meta.title; its stories are not in the catalog.`);
      continue;
    }

    const root = rootOf(title, where);
    for (const story of csf.stories) {
      const tags = uniq([...(csf.meta?.tags ?? []), ...(story.tags ?? [])]);
      const facets = {
        miniapp: miniappOf(title, tags, root, where),
        layer: layerOf(title, tags, root, where),
        status: facet(tags, "status", "status:ready"),
      };
      stories.push({
        id: toId(title, story.name),
        title,
        root,
        name: story.name,
        importPath: relative(app, file).split("\\").join("/"),
        module: relative(repo, file).split("\\").join("/"),
        tags: uniq([facets.miniapp, facets.layer, facets.status, ...tags]),
      });
    }
  }

  stories.sort((left, right) =>
    left.title === right.title
      ? left.name.localeCompare(right.name)
      : left.title.localeCompare(right.title),
  );
  return `${JSON.stringify({ schema: 2, stories }, null, 2)}\n`;
}

let next;
try {
  next = await build();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = await readFile(output, "utf8");
  } catch {
    current = "";
  }
  if (current !== next) {
    console.error("stories.index.json is stale; run `pnpm --filter @suite/ui index:stories`.");
    process.exit(1);
  }
  console.log(`stories.index.json is current (${JSON.parse(next).stories.length} stories).`);
} else {
  await writeFile(output, next);
  console.log(`wrote stories.index.json (${JSON.parse(next).stories.length} stories).`);
}
