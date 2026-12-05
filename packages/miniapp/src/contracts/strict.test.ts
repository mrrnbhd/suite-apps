import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { miniappDocumentSchema, miniappManifestSchema, parseMiniappManifest } from "../manifest.js";
import {
  suiteScreenRowSchema,
  suiteScreenSchema,
  suiteScreenWidgetSchema,
} from "../screens/index.js";
import {
  miniappCommandContributionSchema,
  miniappProviderContributionSchema,
  suiteAppManifestSchema,
  suiteAppUpdateSchema,
  suiteArtifactFileSchema,
  suiteArtifactSchema,
  suiteArtifactSignatureSchema,
  suiteDeploymentAuthSchema,
  suiteDeploymentFeaturesSchema,
  suiteDeploymentSchema,
  suiteHubSchema,
  suiteSyncErrorSchema,
  suiteSyncKitsSchema,
  suiteSyncMemberSchema,
  suiteSyncMembershipNoticeSchema,
  suiteSyncStatusSchema,
  suiteUpdateStateSchema,
  suiteWidgetCaptureResultSchema,
  suiteWidgetCaptureSchema,
  suiteWidgetFieldSchema,
  suiteWidgetSchema,
  suiteWidgetSettingSchema,
  suiteWidgetsSchema,
} from "./index.js";
import { parseWith } from "./parse.js";

const SHA = "a".repeat(64);
const SIGNATURE = "c2lnbmF0dXJl";

/**
 * A valid value for every exported schema with an object shape.
 *
 * If a schema here starts accepting `extra`, the rule in `parse.ts` has been
 * broken: an app decoding the schema directly would accept a field the contract
 * does not declare.
 */
const exactCases: ReadonlyArray<readonly [string, Schema.ConstraintDecoder<unknown>, unknown]> = [
  [
    "suiteAppUpdateSchema",
    suiteAppUpdateSchema,
    { feed: "https://releases.suite.run/canvas/stable" },
  ],
  [
    "suiteAppManifestSchema",
    suiteAppManifestSchema,
    {
      format: "suite.app",
      id: "canvas",
      name: "Suite Canvas",
      version: "0.1.0",
      deepLinkPrefix: "suite://canvas/",
    },
  ],
  ["suiteArtifactFileSchema", suiteArtifactFileSchema, { path: "index.js", sha256: SHA, size: 1 }],
  [
    "suiteArtifactSignatureSchema",
    suiteArtifactSignatureSchema,
    { algorithm: "ed25519", keyFingerprint: "b".repeat(32), value: "c2ln" },
  ],
  [
    "suiteArtifactSchema",
    suiteArtifactSchema,
    {
      format: "suite.artifact",
      contractVersion: "1.0.0",
      kind: "app",
      id: "canvas",
      name: "Suite Canvas",
      version: "0.1.8",
      files: [{ path: "canvas.AppImage", sha256: SHA, size: 1 }],
      signature: { algorithm: "ed25519", keyFingerprint: "b".repeat(32), value: "c2ln" },
    },
  ],
  [
    "suiteDeploymentAuthSchema",
    suiteDeploymentAuthSchema,
    {
      issuer: "https://start.suite.run",
      jwks: "https://start.suite.run/jwks",
      clientId: "suite-desktop",
    },
  ],
  ["suiteDeploymentFeaturesSchema", suiteDeploymentFeaturesSchema, {}],
  [
    "suiteDeploymentSchema",
    suiteDeploymentSchema,
    {
      format: "suite.deployment",
      formatVersion: 1,
      mode: "hosted",
      controlPlane: "https://start.suite.run",
      auth: {
        issuer: "https://start.suite.run",
        jwks: "https://start.suite.run/jwks",
        clientId: "suite-desktop",
      },
      relays: {},
      features: {},
      issuedAt: "2026-11-04T20:00:00.000Z",
    },
  ],
  [
    "suiteHubSchema",
    suiteHubSchema,
    {
      format: "suite.hub",
      running: true,
      scope: "network",
      port: 8787,
      address: null,
      startedAt: null,
      updatedAt: "2026-11-06T12:05:00.000Z",
    },
  ],
  ["suiteSyncStatusSchema", suiteSyncStatusSchema, { state: "syncing", count: 1 }],
  [
    "suiteSyncMemberSchema",
    suiteSyncMemberSchema,
    { deviceId: "a", name: "Laptop", role: "owner" },
  ],
  [
    "suiteSyncMembershipNoticeSchema",
    suiteSyncMembershipNoticeSchema,
    { change: "roster", members: [] },
  ],
  [
    "suiteSyncErrorSchema",
    suiteSyncErrorSchema,
    { code: "unknown", operation: "status", message: "Not connected." },
  ],
  [
    "suiteSyncKitsSchema",
    suiteSyncKitsSchema,
    { format: "suite.sync-kits", updatedAt: "2026-11-06T12:00:00.000Z", kits: [] },
  ],
  [
    "suiteUpdateStateSchema",
    suiteUpdateStateSchema,
    { format: "suite.update-state", version: "0.4.0" },
  ],
  ["suiteWidgetFieldSchema", suiteWidgetFieldSchema, { id: "title", label: "Title", type: "text" }],
  [
    "suiteWidgetSettingSchema",
    suiteWidgetSettingSchema,
    { id: "project", label: "Project", type: "text" },
  ],
  [
    "suiteWidgetSchema",
    suiteWidgetSchema,
    {
      id: "quick-task",
      title: "New task",
      size: "2x1",
      capabilities: ["capture"],
      action: {
        kind: "capture",
        fields: [{ id: "title", label: "Task", type: "text" }],
      },
    },
  ],
  [
    "suiteWidgetsSchema",
    suiteWidgetsSchema,
    [
      {
        id: "quick-task",
        title: "New task",
        size: "2x1",
        capabilities: ["capture"],
        action: {
          kind: "capture",
          fields: [{ id: "title", label: "Task", type: "text" }],
        },
      },
    ],
  ],
  [
    "suiteWidgetCaptureSchema",
    suiteWidgetCaptureSchema,
    { widget: "quick-task", action: "capture", values: { title: "Ship it" } },
  ],
  [
    "suiteWidgetCaptureResultSchema",
    suiteWidgetCaptureResultSchema,
    { ok: true, message: "Added to the inbox" },
  ],
  [
    "suiteScreenWidgetSchema",
    suiteScreenWidgetSchema,
    { registryId: "desk.apps", size: "full", x: 0, y: 0 },
  ],
  [
    "suiteScreenRowSchema",
    suiteScreenRowSchema,
    {
      kind: "row",
      size: "full",
      x: 0,
      y: 0,
      items: [
        { registryId: "desk.apps", weight: 1 },
        { registryId: "planner.quick-task", weight: 1 },
      ],
    },
  ],
  [
    "suiteScreenSchema",
    suiteScreenSchema,
    { format: "suite.screen", version: 3, id: "home", name: "Home", widgets: [] },
  ],
  [
    "miniappDocumentSchema",
    miniappDocumentSchema,
    { id: "canvas", format: "suite.canvas", version: 1 },
  ],
  [
    "miniappProviderContributionSchema",
    miniappProviderContributionSchema,
    { kind: "commands", entry: "commands" },
  ],
  [
    "miniappCommandContributionSchema",
    miniappCommandContributionSchema,
    { id: "canvas.new-card", title: "New card" },
  ],
  [
    "miniappManifestSchema",
    miniappManifestSchema,
    {
      format: "suite.miniapp",
      id: "canvas",
      name: "Canvas",
      version: "1.0.0",
      entry: "index.html",
      contractVersion: 1,
      capabilities: [],
      files: [{ path: "index.html", sha256: SHA, bytes: 1 }],
      signature: SIGNATURE,
    },
  ],
];

/** Decode one exported schema directly, the way an app would outside `parseWith`. */
function directIssues(schema: Schema.ConstraintDecoder<unknown>, value: unknown) {
  const result = Schema.decodeUnknownResult(schema)(value);
  return result._tag === "Success" ? null : result.failure.message;
}

/** The value with one undeclared key inside its own object, array element included. */
function withExtra(value: unknown): unknown {
  if (Array.isArray(value)) {
    const [first, ...rest] = value as readonly Record<string, unknown>[];
    return [{ ...(first ?? {}), extra: true }, ...rest];
  }
  return { ...(value as Record<string, unknown>), extra: true };
}

describe("an exported schema is exact on its own", () => {
  it.each(exactCases)("refuses an extra top-level key on %s", (_name, schema, value) => {
    // The valid value is accepted, so a refusal below is about the extra key.
    expect(directIssues(schema, value)).toBeNull();
    expect(directIssues(schema, withExtra(value))).not.toBe(null);
  });

  it("refuses an extra key on a direct `Schema.decodeUnknownSync`", () => {
    expect(() =>
      Schema.decodeUnknownSync(suiteScreenSchema)({
        format: "suite.screen",
        version: 3,
        id: "home",
        name: "Home",
        widgets: [],
        path: "/tmp/anything",
      }),
    ).toThrow();
  });

  it("refuses a nested extra field the review named", () => {
    const manifest = {
      format: "suite.miniapp",
      id: "canvas",
      name: "Canvas",
      version: "1.0.0",
      entry: "index.html",
      contractVersion: 1,
      capabilities: [],
      documents: [{ id: "canvas", format: "suite.canvas", version: 1, extra: true }],
      files: [{ path: "index.html", sha256: SHA, bytes: 1 }],
      signature: SIGNATURE,
    };
    expect(parseMiniappManifest(manifest).ok).toBe(false);
    expect(directIssues(miniappManifestSchema, manifest)).toContain("documents");
  });

  it("refuses an unknown key in a Screen instance's settings", () => {
    const value = {
      format: "suite.screen",
      version: 3,
      id: "home",
      name: "Home",
      widgets: [
        {
          registryId: "desk.apps",
          size: "full",
          x: 0,
          y: 0,
          settings: { "Not A Key": "kept" },
        },
      ],
    };
    const parsed = parseWith(suiteScreenSchema, value);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.map((issue) => issue.path)).toContain("widgets.0.settings.Not A Key");
    expect(parsed.issues[0]?.message).toBe("Invalid key in record");
  });

  it("refuses an unknown key in a widget capture's values", () => {
    const parsed = parseWith(suiteWidgetCaptureSchema, {
      widget: "quick-task",
      action: "capture",
      values: { "Not A Key": "x" },
    });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues).toEqual([{ path: "values.Not A Key", message: "Invalid key in record" }]);
  });

  it("still keeps a settings key the widget id grammar allows", () => {
    // A Screen keeps an unknown but well-formed setting: a newer widget may read
    // it, and the Screen may not know which apps are installed.
    const parsed = parseWith(suiteScreenSchema, {
      format: "suite.screen",
      version: 3,
      id: "home",
      name: "Home",
      widgets: [
        { registryId: "desk.apps", size: "full", x: 0, y: 0, settings: { "future-key": "kept" } },
      ],
    });
    expect(parsed.ok).toBe(true);
  });
});
