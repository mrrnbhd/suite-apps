import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The superapp boundary.
 *
 * The superapp brokers the envelope and never reads Chat's payload. This test
 * walks the superapp source and fails if either imports Chat, names its document
 * format, or depends on the Chat workspace package. It is deliberately a source
 * scan: a package graph alone cannot see a type-only import or a string literal.
 */
const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SUPERAPPS = ["superapps/desk", "superapps/go"];
const SOURCE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/u;
const FORBIDDEN = ["@suite/chat", "suite.chat.conversation", "ChatDocument", "ChatMessage"];

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) {
      continue;
    }
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(path));
    } else if (SOURCE.test(entry.name)) {
      files.push(path);
    }
  }
  return files;
}

describe("the superapp import graph", () => {
  it("never imports Chat or parses a Chat message", () => {
    const offenders: string[] = [];
    for (const app of SUPERAPPS) {
      for (const file of sourceFiles(join(ROOT, app, "src"))) {
        const text = readFileSync(file, "utf8");
        for (const needle of FORBIDDEN) {
          if (text.includes(needle)) offenders.push(`${file.replace(`${ROOT}/`, "")}: ${needle}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("does not depend on the Chat workspace package", () => {
    const offenders: string[] = [];
    for (const app of SUPERAPPS) {
      const manifest = JSON.parse(readFileSync(join(ROOT, app, "package.json"), "utf8")) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
      if (names.includes("@suite/chat")) offenders.push(app);
    }
    expect(offenders).toEqual([]);
  });
});
