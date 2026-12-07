/**
 * Build, verify and install one miniapp pack.
 *
 * Readiness used to own this loop three times over: build an app's signed
 * archive, check its sidecar, signature and every payload hash, then install it
 * into a temporary Desk data root through `installedMiniapps.ts` and remove it.
 * The gate needs the same proof per pack row but not the app suites, so the loop
 * lives here and both callers share it.
 *
 * The archive is throwaway. A gate run on CI has no owner signing key, so the
 * caller may pass a gate key pair it generated for that process: the builders
 * sign against that public half only behind their explicit `--gate-proof` flag,
 * and the install trusts it only through the options passed here. A normal build
 * keeps the pinned key path untouched.
 *
 * spec: C4.2
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  isSafeMiniappVersion,
  miniappAllows,
  miniappMinimumSuperapp,
  parseMiniappManifest,
  sha256Hex,
  verifyMiniappFiles,
  verifyMiniappSignature,
} from "@suite/miniapp";
import { readMiniappArchive } from "@suite/superapp-runtime/superapp";
import { KEYS, ROOT } from "./keys.mjs";

const DECODER = new TextDecoder();

/**
 * The apps whose rows ship a signed pack.
 *
 * `repo` is the gate row. A builder that signs and builds in one command names
 * `buildScript`; Chat's build emits the directory and the shared signer writes
 * the archive, so it names `prepare` and is signed by `scripts/miniapp.mjs`.
 */
export const PACK_MINIAPPS = [
  {
    app: "budget",
    repo: "budget",
    name: "Budget",
    package: "@suite/budget",
    buildScript: "budget:miniapp",
    sourceManifest: "miniapps/budget/pack/miniapp.json",
    devDir: "miniapps/budget/.dev",
  },
  {
    app: "planner",
    repo: "planner",
    name: "Planner",
    package: "@suite/planner",
    buildScript: "planner:miniapp",
    sourceManifest: "miniapps/planner/pack/miniapp.json",
    devDir: "miniapps/planner/.dev",
  },
  {
    app: "canvas",
    repo: "canvas",
    name: "Canvas",
    package: "@suite/canvas",
    buildScript: "canvas:miniapp",
    sourceManifest: "miniapps/canvas/pack/miniapp.json",
    devDir: "miniapps/canvas/.dev",
  },
  {
    app: "help",
    repo: "help",
    name: "Help",
    package: "@suite/help",
    buildScript: "help:miniapp",
    sourceManifest: "miniapps/help/pack/miniapp.json",
    devDir: "miniapps/help/.dev",
  },
  {
    app: "chat",
    repo: "chat",
    name: "Chat",
    package: "@suite/chat",
    prepare: ["--filter", "@suite/chat", "run", "build"],
    distDir: "miniapps/chat/.dev/pack",
    sourceManifest: "miniapps/chat/pack/miniapp.json",
    devDir: "miniapps/chat/.dev",
  },
];

/** The pack a gate row ships, or undefined when the row ships none. */
export function packForRepo(repo) {
  return PACK_MINIAPPS.find((pack) => pack.repo === repo);
}

/** The archive a builder writes for one app. */
export function archivePathFor(pack, version, root = ROOT) {
  return join(root, pack.devDir, `${pack.app}-${version}.suiteminiapp`);
}

/**
 * Does the entry seal its own network?
 *
 * This mirrors `miniappDocumentSealsNetwork` in
 * `superapps/go/src/contract/miniapp.ts`: a miniapp without the `network`
 * capability must name `default-src 'self'` (or `'none'`) and `connect-src
 * 'none'` (or `'self'`). The go contract is not importable from this Node
 * script, so the parser stays here with the same accepted values.
 */
function entrySealsNetwork(html) {
  const policies = [...html.matchAll(/<meta\b[^>]*>/giu)]
    .filter((match) => /http-equiv\s*=\s*["']?content-security-policy["']?/iu.test(match[0]))
    .map((match) => /content\s*=\s*("([^"]*)"|'([^']*)')/iu.exec(match[0]))
    .flatMap((match) => (match === null ? [] : [match[2] ?? match[3] ?? ""]));
  return policies.some((policy) => {
    const directives = new Map();
    for (const part of policy.split(";")) {
      const [name, ...values] = part.trim().split(/\s+/u);
      if (name === undefined || name.length === 0) continue;
      directives.set(name.toLowerCase(), values.join(" ").toLowerCase());
    }
    const connect = directives.get("connect-src") ?? "";
    const fallback = directives.get("default-src") ?? "";
    const sealedFallback = fallback === "'self'" || fallback === "'none'";
    const sealedConnect = connect === "'none'" || connect === "'self'";
    return sealedFallback && sealedConnect;
  });
}

/**
 * Why a built entry would not launch as a miniapp, or an empty list.
 *
 * Launch metadata, not a launch: the installer's own builders already require a
 * sealed policy, and the superapp refuses an entry it cannot load. These are the
 * same facts `checkNetworkPolicy` applies in the go superapp: a pack without the
 * `network` capability must seal itself, while one that declares `network` must
 * carry a non-empty exact-origin allowlist.
 */
export function entryProblems(manifest, files) {
  const problems = [];
  if (!files.has(manifest.entry)) {
    problems.push(`the entry ${manifest.entry} is not in the archive`);
    return problems;
  }
  const html = DECODER.decode(files.get(manifest.entry));
  if (!/<meta\b[^>]*http-equiv\s*=\s*["']?Content-Security-Policy["']?/iu.test(html)) {
    problems.push("the entry has no Content-Security-Policy meta tag");
  }
  if (miniappAllows({ capabilities: manifest.capabilities ?? [] }, "network")) {
    if ((manifest.network?.allow ?? []).length === 0) {
      problems.push(
        'the miniapp declares "network" but carries no exact-origin network.allow list',
      );
    }
  } else if (!entrySealsNetwork(html)) {
    problems.push(
      'the entry\'s CSP does not seal the network; a miniapp without the "network" ' +
        "capability needs default-src 'self' (or 'none') and connect-src 'none' (or 'self')",
    );
  }
  if (!/<script\b(?=[^>]*\btype="module")[^>]*\bsrc="[^"]+"/iu.test(html)) {
    problems.push("the entry has no module script");
  }
  return problems;
}

/**
 * The throwaway key a gate process signs and installs with.
 *
 * One pair per process: five pack rows share it, and the private half never
 * leaves the process. It is not a release key and the archive it signs is never
 * published.
 */
let gateKeyPairPromise = null;
export function gateSigningKey() {
  // Cache the in-flight promise, not the resolved pair: two concurrent first
  // calls must share one key, not race and overwrite each other.
  gateKeyPairPromise ??= import("@suite/miniapp")
    .then(({ generateMiniappKeyPair }) => generateMiniappKeyPair())
    .catch((error) => {
      // Do not memoise a failed generation; the next caller may retry.
      gateKeyPairPromise = null;
      throw error;
    });
  return gateKeyPairPromise.then((pair) => ({
    mode: "gate",
    privateKeyBase64: pair.secretKeyBase64,
    expectedPublicKeyBase64: pair.publicKeyBase64,
  }));
}

function run(command, args, cwd, env) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: "pipe",
    env: env === undefined ? process.env : { ...process.env, ...env },
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error ?? null,
  };
}

function tail(text, lines = 30) {
  return text.trimEnd().split("\n").slice(-lines).join("\n");
}

function failure(pack, detail, facts = {}) {
  return {
    ok: false,
    app: pack?.app ?? "unknown",
    name: pack?.name ?? "unknown",
    detail,
    ...facts,
  };
}

function buildPack(pack, { root, outPath, signing }) {
  const gate = signing.mode === "gate";
  // The private half travels in the environment the builders already read, so it
  // never appears in a process list or CI argv. Only the public half is a flag.
  const signingArgs = gate ? ["--gate-proof", signing.expectedPublicKeyBase64] : [];
  const signingEnv = gate ? { [KEYS.miniapp.env]: signing.privateKeyBase64 } : undefined;
  if (pack.buildScript !== undefined) {
    return run("pnpm", [pack.buildScript, "--out", outPath, ...signingArgs], root, signingEnv);
  }
  const prepare = run("pnpm", pack.prepare, root);
  if (prepare.status !== 0) return prepare;
  return run(
    "node",
    ["scripts/miniapp.mjs", "--dir", pack.distDir, "--out", outPath, ...signingArgs],
    root,
    signingEnv,
  );
}

/**
 * Read and verify one archive without installing it.
 *
 * The sidecar digest, the signature against the expected key, every payload
 * hash, and the entry's launch metadata. The installer verifies again; this is
 * the part a report can name.
 */
export async function inspectArchive(path, expectedPublicKeyBase64) {
  const bytes = new Uint8Array(readFileSync(path));
  const sha256 = await sha256Hex(bytes);
  const sidecarPath = `${path}.sha256`;
  const sidecar = existsSync(sidecarPath)
    ? readFileSync(sidecarPath, "utf8").trim().split(/\s+/u)[0]
    : null;
  const archive = await readMiniappArchive(bytes);
  const parsed = parseMiniappManifest(JSON.parse(DECODER.decode(archive.manifestBytes)));
  if (!parsed.ok) {
    throw new Error(
      `The archive manifest is invalid: ${parsed.issues
        .map((issue) => `${issue.path}: ${issue.message}`)
        .join("; ")}`,
    );
  }
  const manifest = parsed.value;
  const signature = await verifyMiniappSignature(manifest, expectedPublicKeyBase64);
  const fileMismatches = await verifyMiniappFiles(
    manifest,
    async (filePath) => archive.files.get(filePath) ?? null,
  );

  return {
    bytes,
    sha256,
    sidecar,
    sidecarMatches: sidecar === sha256,
    manifest,
    signature,
    fileMismatches,
    archiveFiles: archive.files,
  };
}

/**
 * Compile the superapp's modules once per root, so five pack rows do not run
 * `tsc` five times. A dist that already exists is the build.
 *
 * Desk's build imports `@suite/sync-server/dist/child.js`, and the gate's
 * library step builds `packages/*` but not `services/relay`. On a fresh CI
 * checkout that module is absent, so build it here before `tsc`; locally a
 * previous sync row can hide the gap.
 */
const superappBuilds = new Map();

function ensureSyncServer(root) {
  const child = join(root, "services", "relay", "dist", "child.js");
  if (existsSync(child)) return { status: 0, stdout: "", stderr: "" };
  return run("pnpm", ["--filter", "@suite/sync-server", "run", "build"], root);
}

export function ensureSuperappModules(root = ROOT, { reuseExisting = false } = {}) {
  const dist = join(root, "superapps", "desk", "dist", "installedMiniapps.js");
  if (reuseExisting && existsSync(dist)) {
    return Promise.resolve({ ok: true, status: 0, output: "" });
  }
  if (!superappBuilds.has(root)) {
    superappBuilds.set(
      root,
      Promise.resolve().then(() => {
        const sync = ensureSyncServer(root);
        if (sync.status !== 0) return sync;
        return run(
          "pnpm",
          ["--filter", "@suite/desk", "exec", "tsc", "-p", "tsconfig.build.json"],
          root,
        );
      }),
    );
  }
  return superappBuilds.get(root).then(
    (result) => {
      const outcome = {
        ok: result.status === 0,
        status: result.status,
        output: `${result.stdout}\n${result.stderr}`,
      };
      // A failed build is not a cache entry: a later row may retry after the
      // transient cause is gone.
      if (!outcome.ok) superappBuilds.delete(root);
      return outcome;
    },
    (error) => {
      superappBuilds.delete(root);
      return { ok: false, status: 1, output: String(error) };
    },
  );
}

/**
 * A host one below the floor this pack declares, and the sentence that refusal
 * must carry.
 *
 * The positive install proves the pack fits today's host. That alone cannot
 * catch a pack whose floor was lowered by mistake: it would still install. This
 * probe installs the same bytes on a host just under the declared minimum and
 * requires the refusal to name the mismatch. A pack that installs there is not
 * enforcing its own floor.
 */
export function floorProbe(manifest) {
  const floor = miniappMinimumSuperapp(manifest);
  if (floor !== undefined && Number.isInteger(floor) && floor > 0) {
    return {
      field: "superappVersion",
      value: floor - 1,
      expected: `needs superapp ${floor}`,
    };
  }
  if (Number.isInteger(manifest.contractVersion)) {
    return {
      field: "contractVersion",
      value: Math.max(manifest.contractVersion - 1, 0),
      expected: `needs miniapp contract ${manifest.contractVersion}`,
    };
  }
  return null;
}

/** The trust options a proof installs with: the caller's key, never a pinned default. */
function trustOptions(manifest, expectedPublicKeyBase64, capabilities) {
  return {
    publishers: [
      {
        id: manifest.publisher?.id ?? manifest.id,
        key: expectedPublicKeyBase64,
        source: "preinstalled",
      },
    ],
    superappContractVersion: capabilities.contractVersion,
    superappVersion: capabilities.version,
    superappCapabilities: capabilities.capabilities,
    rings: capabilities.rings,
  };
}

/** Install, read the installed tree, remove, and read the root again. */
async function installAndRemove(
  pack,
  verified,
  { root: repoRoot, expectedPublicKeyBase64, dataRootParent, rings },
) {
  const { manifest } = verified;
  let dataRoot = null;

  try {
    const installedMiniappsUrl = pathToFileURL(
      join(repoRoot, "superapps", "desk", "dist", "installedMiniapps.js"),
    );
    const miniappsUrl = pathToFileURL(join(repoRoot, "superapps", "desk", "dist", "miniapps.js"));
    const [
      { installMiniappArchive, loadInstalledMiniapps, uninstallMiniappVersion },
      { SUPERAPP_CAPABILITIES, SUPERAPP_CONTRACT_VERSION, SUPERAPP_VERSION },
    ] = await Promise.all([import(installedMiniappsUrl.href), import(miniappsUrl.href)]);

    const options = trustOptions(manifest, expectedPublicKeyBase64, {
      capabilities: SUPERAPP_CAPABILITIES,
      contractVersion: SUPERAPP_CONTRACT_VERSION,
      version: SUPERAPP_VERSION,
      rings,
    });

    mkdirSync(dataRootParent, { recursive: true });
    dataRoot = mkdtempSync(join(dataRootParent, `${pack.app}-`));

    const installed = await installMiniappArchive(verified.bytes, dataRoot, options);
    const expectedRoot = join(dataRoot, manifest.id, manifest.version);
    if (resolve(installed.root) !== resolve(expectedRoot)) {
      throw new Error(`installed at ${installed.root}, expected ${expectedRoot}`);
    }

    const installedManifest = parseMiniappManifest(
      JSON.parse(readFileSync(join(installed.root, "miniapp.json"), "utf8")),
    );
    if (!installedManifest.ok) throw new Error("the installed manifest is invalid");
    if (
      installedManifest.value.id !== manifest.id ||
      installedManifest.value.version !== manifest.version ||
      installedManifest.value.signature !== manifest.signature
    ) {
      throw new Error("the installed manifest differs from the verified archive");
    }

    const expectedCapabilities = new Set([
      ...manifest.capabilities,
      ...(manifest.optionalCapabilities ?? []),
    ]);
    const missingCapabilities = [...expectedCapabilities].filter(
      (capability) => !installed.capabilities.includes(capability),
    );
    if (missingCapabilities.length > 0) {
      throw new Error(
        `the installed miniapp is missing capabilities ${missingCapabilities.join(", ")}`,
      );
    }
    const installedContributions = JSON.stringify(installed.contributions ?? {});
    if (installedContributions !== JSON.stringify(manifest.contributions ?? {})) {
      throw new Error("the installed miniapp's contributions differ from the signed manifest");
    }

    let files = 0;
    for (const file of manifest.files) {
      const bytes = new Uint8Array(readFileSync(join(installed.root, ...file.path.split("/"))));
      if (bytes.byteLength !== file.bytes || (await sha256Hex(bytes)) !== file.sha256) {
        throw new Error(`the installed file ${file.path} does not match the signed hash`);
      }
      files += 1;
    }

    const scan = await loadInstalledMiniapps(dataRoot, options);
    if (scan.issues.length > 0) {
      throw new Error(
        `the installed scan reported ${scan.issues.map((issue) => issue.message).join("; ")}`,
      );
    }
    if (scan.miniapps.length !== 1 || scan.miniapps[0]?.id !== manifest.id) {
      throw new Error("the installed scan did not return the miniapp it just installed");
    }

    await uninstallMiniappVersion(dataRoot, manifest.id, manifest.version);

    // The pack must also refuse a host below the floor it declares. Without this
    // a pack whose floor was lowered by mistake would still pass the positive
    // install, and the mismatch would surface on a person's machine.
    const probe = floorProbe(manifest);
    if (probe !== null) {
      const lower = trustOptions(manifest, expectedPublicKeyBase64, {
        capabilities: SUPERAPP_CAPABILITIES,
        contractVersion:
          probe.field === "contractVersion" ? probe.value : SUPERAPP_CONTRACT_VERSION,
        version: probe.field === "superappVersion" ? probe.value : SUPERAPP_VERSION,
        rings,
      });
      const probeRoot = mkdtempSync(join(dataRootParent, `${pack.app}-floor-`));
      try {
        await installMiniappArchive(verified.bytes, probeRoot, lower);
        throw new Error(
          `installed on a host below its declared floor (${probe.field}=${probe.value}); it must refuse`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!message.includes(probe.expected)) {
          throw new Error(
            `a host below the floor did not refuse with "${probe.expected}": ${message}`,
          );
        }
      } finally {
        rmSync(probeRoot, { recursive: true, force: true });
      }
    }

    const after = await loadInstalledMiniapps(dataRoot, options);
    if (after.miniapps.length !== 0 || after.issues.length !== 0) {
      throw new Error("the root still reports a miniapp after removal");
    }
    if (existsSync(installed.root)) throw new Error("the removed version directory still exists");

    const idDir = join(dataRoot, manifest.id);
    const leftover = existsSync(idDir) ? readdirSync(idDir).sort() : [];
    const unexpected = leftover.filter((entry) => entry !== "publisher.json");
    if (unexpected.length > 0) {
      throw new Error(`removal left ${unexpected.join(", ")} under the id directory`);
    }

    return {
      ok: true,
      files,
      publisher: installed.publisher,
      detail: `${manifest.id} ${manifest.version} installed, verified, refused below its floor, and removed`,
      floorProbe: probe === null ? "none declared" : `${probe.field} ${probe.value}`,
    };
  } catch (error) {
    return {
      ok: false,
      files: 0,
      detail: error instanceof Error ? error.message : String(error),
    };
  } finally {
    if (dataRoot !== null) rmSync(dataRoot, { recursive: true, force: true });
  }
}

/**
 * The whole proof for one app: build, inspect, install and remove.
 *
 * Returns row facts rather than throwing so the gate can report a failed row and
 * the readiness matrix can print the same columns.
 */
export async function provePack(
  pack,
  { root = ROOT, signing, build = true, reuseSuperappModules = false, rings = ["stable"] } = {},
) {
  if (pack === undefined) return failure(undefined, "no pack builder is defined for this row");
  if (typeof signing?.expectedPublicKeyBase64 !== "string") {
    return failure(pack, "no expected public key; a pack is never verified blind");
  }

  let source;
  try {
    source = JSON.parse(readFileSync(join(root, pack.sourceManifest), "utf8"));
  } catch (error) {
    return failure(pack, `${pack.sourceManifest} is not readable JSON: ${error.message}`, {
      buildOk: false,
      buildDetail: "no source manifest",
    });
  }
  if (source === null || typeof source !== "object" || Array.isArray(source)) {
    return failure(pack, `${pack.sourceManifest} must be a JSON object`, {
      buildOk: false,
      buildDetail: "invalid source manifest",
    });
  }
  if (typeof source.version !== "string" || source.version.trim().length === 0) {
    return failure(pack, `${pack.sourceManifest} has no version`, {
      buildOk: false,
      buildDetail: "invalid source manifest",
    });
  }
  if (!isSafeMiniappVersion(source.version)) {
    return failure(pack, `${pack.sourceManifest} has an unsafe version`, {
      buildOk: false,
      buildDetail: "invalid source manifest",
    });
  }

  const archivePath = archivePathFor(pack, source.version, root);
  if (build) {
    rmSync(archivePath, { force: true });
    rmSync(`${archivePath}.sha256`, { force: true });

    const result = buildPack(pack, { root, outPath: archivePath, signing });
    if (result.status !== 0) {
      const spawnError = result.error === null ? "" : ` (${result.error.message})`;
      return failure(
        pack,
        `build exited ${result.status}${spawnError}\n${tail(`${result.stdout}\n${result.stderr}`)}`,
        {
          version: source.version,
          buildOk: false,
          buildDetail: `exit ${result.status}`,
        },
      );
    }
  }

  const buildState = { buildOk: true, buildDetail: build ? "built" : "reused" };
  if (!existsSync(archivePath)) {
    return failure(pack, `the build wrote no archive at ${archivePath}`, {
      version: source.version,
      buildOk: false,
      buildDetail: "no archive",
      archiveMissing: true,
    });
  }

  let verified;
  try {
    verified = await inspectArchive(archivePath, signing.expectedPublicKeyBase64);
  } catch (error) {
    return failure(pack, error instanceof Error ? error.message : String(error), {
      version: source.version,
      ...buildState,
      buildDetail: "unreadable archive",
    });
  }

  const { manifest } = verified;
  const launch = entryProblems(manifest, verified.archiveFiles);

  const signature =
    verified.signature && verified.sidecarMatches && verified.fileMismatches.length === 0;
  const facts = {
    ...buildState,
    version: manifest.version,
    capabilities: manifest.capabilities ?? [],
    optionalCapabilities: manifest.optionalCapabilities ?? [],
    contributions: summarizeContributions(manifest.contributions),
    fileCount: manifest.files.length,
    signature,
    launch: launch.length === 0,
    install: false,
    installDetail: "",
  };

  if (!signature) {
    const reasons = [];
    if (!verified.signature) reasons.push("the signature does not verify against the expected key");
    if (!verified.sidecarMatches) reasons.push("the .sha256 sidecar does not match the archive");
    if (verified.fileMismatches.length > 0) {
      reasons.push(
        `file hash mismatch: ${verified.fileMismatches
          .map((mismatch) => `${mismatch.path} (${mismatch.reason})`)
          .join(", ")}`,
      );
    }
    return failure(pack, reasons.join("; "), { ...facts, installDetail: reasons.join("; ") });
  }
  if (launch.length > 0) {
    return failure(pack, `launch metadata: ${launch.join("; ")}`, {
      ...facts,
      installDetail: `launch metadata: ${launch.join("; ")}`,
    });
  }

  const modules = await ensureSuperappModules(root, { reuseExisting: reuseSuperappModules });
  if (!modules.ok) {
    return failure(pack, `the superapp modules did not compile\n${tail(modules.output)}`, facts);
  }

  const install = await installAndRemove(pack, verified, {
    root,
    expectedPublicKeyBase64: signing.expectedPublicKeyBase64,
    dataRootParent: join(root, ".dev", "pack-proof", "roots"),
    rings,
  });
  return {
    ok: install.ok,
    app: pack.app,
    name: pack.name,
    ...facts,
    install: install.ok,
    installDetail: install.detail,
    hostFloor: install.floorProbe ?? "none declared",
    detail: install.ok
      ? `${manifest.id} ${manifest.version} verified and installed`
      : install.detail,
  };
}

/**
 * Whether a row is green once its own checks and its pack proof are known.
 *
 * Extracted so the gate's decision is testable without running the gate.
 */
export function packRowOutcome({ checkOk, proof }) {
  if (!checkOk) return { ok: false, detail: "repository checks failed" };
  if (proof === undefined) return { ok: true, detail: "passed" };
  if (!proof.ok) return { ok: false, detail: `pack proof failed: ${proof.detail}` };
  return { ok: true, detail: "passed" };
}

/** `commands:3, providers:2`, or `none`. */
export function summarizeContributions(contributions) {
  if (contributions === undefined || contributions === null) return "none";
  const parts = Object.entries(contributions)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => {
      const count = Array.isArray(value) ? value.length : 1;
      return `${key}:${count}`;
    });
  return parts.length === 0 ? "none" : parts.join(", ");
}
