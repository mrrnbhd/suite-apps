import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isFirstRun } from "./onboarding.js";
import { ResetSuiteError, recoverInterruptedReset, resetSuite } from "./reset.js";

const made: string[] = [];

async function workspace(): Promise<{ base: string; root: string }> {
  const base = await mkdtemp(join(tmpdir(), "suite-reset-test-"));
  made.push(base);
  const root = join(base, "desk");
  await mkdir(join(root, "identity"), { recursive: true });
  await mkdir(join(root, "screens"), { recursive: true });
  await writeFile(join(root, "onboarding.json"), '{"version":1,"completed":true}\n');
  await writeFile(join(root, "theme.json"), '{"preset":"suite"}\n');
  await writeFile(join(root, "spaces.loro"), "space\n");
  await writeFile(join(root, "identity", "device.json"), '{"secretKey":"secret"}\n');
  await writeFile(join(root, "screens", "desk-home.loro"), "screen\n");
  return { base, root };
}

async function exists(path: string): Promise<boolean> {
  return stat(path)
    .then(() => true)
    .catch(() => false);
}

afterEach(async () => {
  for (const path of made.splice(0)) await rm(path, { recursive: true, force: true });
});

describe("the Desk Reset Suite adapter", () => {
  it("replaces the data root with an empty first-run root", async () => {
    const { root } = await workspace();
    expect(await isFirstRun(root)).toBe(false);

    const result = await resetSuite({ dataRoot: root, now: () => 1_700_000_000_000 });

    expect(result).toEqual({
      replacedFrom: `${root}.reset-1700000000000`,
      replaced: true,
      cleanupPending: false,
    });
    expect(await readdir(root)).toEqual([]);
    expect(await isFirstRun(root)).toBe(true);
    expect(await exists(`${root}.reset-1700000000000`)).toBe(false);
  });

  it("leaves documents, identity and the first-run marker gone", async () => {
    const { root } = await workspace();
    await resetSuite({ dataRoot: root });

    expect(await exists(join(root, "spaces.loro"))).toBe(false);
    expect(await exists(join(root, "identity"))).toBe(false);
    expect(await exists(join(root, "onboarding.json"))).toBe(false);
    expect(await exists(join(root, "theme.json"))).toBe(false);
  });

  it("puts the previous data back when the fresh root cannot be made", async () => {
    const { base, root } = await workspace();

    await expect(
      resetSuite({
        dataRoot: root,
        now: () => 42,
        createRoot: async () => {
          throw new Error("no space");
        },
      }),
    ).rejects.toBeInstanceOf(ResetSuiteError);

    expect(await readFile(join(root, "spaces.loro"), "utf8")).toBe("space\n");
    expect(await readFile(join(root, "identity", "device.json"), "utf8")).toContain("secret");
    expect(await exists(join(base, ".suite-reset-pending.json"))).toBe(false);
    expect(await exists(`${root}.reset-42`)).toBe(false);
  });

  it("changes nothing when the old root cannot be moved aside", async () => {
    const { root } = await workspace();
    await expect(
      resetSuite({
        dataRoot: root,
        swapRename: async () => {
          throw new Error("busy");
        },
      }),
    ).rejects.toMatchObject({ code: "swap-failed" });

    expect(await readFile(join(root, "spaces.loro"), "utf8")).toBe("space\n");
    expect(await isFirstRun(root)).toBe(false);
  });

  it("puts an interrupted reset back on the next start", async () => {
    const { base, root } = await workspace();
    const replaced = `${root}.reset-7`;
    await writeFile(
      join(base, ".suite-reset-pending.json"),
      `${JSON.stringify({ version: 1, dataRoot: root, replacedFrom: replaced, phase: "old-moved", startedAt: 7 })}\n`,
    );
    await rename(root, replaced);

    expect(await recoverInterruptedReset(root)).toBe(true);
    expect(await readFile(join(root, "spaces.loro"), "utf8")).toBe("space\n");
    expect(await exists(join(base, ".suite-reset-pending.json"))).toBe(false);
    expect(await exists(replaced)).toBe(false);
  });

  it("finishes a reset whose fresh root was already made", async () => {
    const { base, root } = await workspace();
    const replaced = `${root}.reset-9`;
    const fresh = join(base, "fresh");
    await writeFile(
      join(base, ".suite-reset-pending.json"),
      `${JSON.stringify({ version: 1, dataRoot: root, replacedFrom: replaced, phase: "new-placed", startedAt: 9 })}\n`,
    );
    await rename(root, replaced);
    await mkdir(fresh);
    await rename(fresh, root);

    expect(await recoverInterruptedReset(root)).toBe(false);
    expect(await readdir(root)).toEqual([]);
    expect(await exists(replaced)).toBe(false);
  });

  it("keeps the old tree when the rename back fails and a store recreates the root", async () => {
    const { root } = await workspace();
    const replaced = `${root}.reset-5`;

    await expect(
      resetSuite({
        dataRoot: root,
        now: () => 5,
        createRoot: async () => {
          throw new Error("no space");
        },
        swapRename: async (from, to) => {
          if (from === replaced) throw new Error("rename back refused");
          await rename(from, to);
        },
      }),
    ).rejects.toMatchObject({ code: "recovery-needed" });

    // The running superapp flushes into the gap and recreates the root. The next
    // start must see this as an unfinished reset, not a completed one.
    await mkdir(join(root, "screens"), { recursive: true });
    await writeFile(join(root, "spaces.loro"), "recreated\n");
    await writeFile(join(root, "screens", "desk-home.loro"), "recreated\n");

    expect(await recoverInterruptedReset(root)).toBe(true);
    expect(await readFile(join(root, "spaces.loro"), "utf8")).toBe("space\n");
    expect(await readFile(join(root, "identity", "device.json"), "utf8")).toContain("secret");
    expect(await exists(replaced)).toBe(false);
  });

  it("keeps the marker and the old tree when its cleanup fails", async () => {
    const { base, root } = await workspace();
    const replaced = `${root}.reset-3`;

    const result = await resetSuite({
      dataRoot: root,
      now: () => 3,
      removeTree: async (path) => {
        if (path === replaced) throw new Error("an open handle");
        await rm(path, { recursive: true, force: true });
      },
    });

    expect(result.cleanupPending).toBe(true);
    expect(await readdir(root)).toEqual([]);
    expect(await readFile(join(replaced, "spaces.loro"), "utf8")).toBe("space\n");
    expect(await exists(join(base, ".suite-reset-pending.json"))).toBe(true);

    // The next start retries the cleanup it deferred.
    expect(await recoverInterruptedReset(root)).toBe(false);
    expect(await exists(replaced)).toBe(false);
    expect(await exists(join(base, ".suite-reset-pending.json"))).toBe(false);
  });
});
