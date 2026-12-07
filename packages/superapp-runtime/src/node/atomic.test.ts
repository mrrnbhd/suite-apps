import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyFileAtomic, writeFileAtomic } from "./atomic.js";
import { FileMechanicsError } from "./errors.js";

let directory = "";

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "suite-atomic-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("writeFileAtomic", () => {
  it("creates a file that did not exist", async () => {
    const path = join(directory, "workspace.canvas");
    await writeFileAtomic(path, new TextEncoder().encode("hello"));
    expect(await readFile(path, "utf8")).toBe("hello");
  });

  it("replaces the whole file and leaves no temp files behind", async () => {
    const path = join(directory, "workspace.canvas");
    await writeFile(path, "the previous version");
    await writeFileAtomic(path, new TextEncoder().encode("the next version"));
    expect(await readFile(path, "utf8")).toBe("the next version");
    expect(await readdir(directory)).toEqual(["workspace.canvas"]);
  });

  it("leaves the previous file untouched when the write fails", async () => {
    const path = join(directory, "workspace.canvas");
    await writeFile(path, "the previous version");
    const missing = join(directory, "nope", "workspace.canvas");

    await expect(writeFileAtomic(missing, new Uint8Array([1]))).rejects.toBeInstanceOf(
      FileMechanicsError,
    );
    expect(await readFile(path, "utf8")).toBe("the previous version");
  });

  it("writes bytes unchanged", async () => {
    const path = join(directory, "bytes.bin");
    const bytes = new Uint8Array([0, 255, 128, 1]);
    await writeFileAtomic(path, bytes);
    expect(new Uint8Array(await readFile(path))).toEqual(bytes);
  });
});

describe("copyFileAtomic", () => {
  it("copies without disturbing the source", async () => {
    const source = join(directory, "source.canvas");
    const target = join(directory, "target.canvas");
    await writeFile(source, "payload");
    await copyFileAtomic(source, target);
    expect(await readFile(target, "utf8")).toBe("payload");
    expect(await readFile(source, "utf8")).toBe("payload");
    expect((await readdir(directory)).sort()).toEqual(["source.canvas", "target.canvas"]);
  });

  it("reports a missing source as a typed failure", async () => {
    await expect(
      copyFileAtomic(join(directory, "missing.canvas"), join(directory, "target.canvas")),
    ).rejects.toBeInstanceOf(FileMechanicsError);
  });
});

/**
 * The write handle, which no real filesystem on a test machine is asked to fail.
 *
 * A handle has to be closed on the path where the write *fails*, not only where it
 * succeeds; a descriptor left open after a failed write is lost for the life of the
 * process. Provoking that from the real filesystem needs a full disk (`EFBIG` after a
 * successful open), so this suite replaces `open` with a handle whose first write
 * rejects. It counts opens and closes rather than trusting that one implies the other.
 */
const handleMock = vi.hoisted(() => ({
  opened: 0,
  closed: 0,
  failWrites: false,
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    open: async (path: string, flags: string, mode?: number) => {
      const handle = await actual.open(path, flags, mode as never);
      handleMock.opened += 1;
      return {
        writeFile: (data: Uint8Array) =>
          handleMock.failWrites
            ? Promise.reject(new Error("ENOSPC: no space left on device"))
            : handle.writeFile(data),
        sync: () => handle.sync(),
        close: () => {
          handleMock.closed += 1;
          return handle.close();
        },
      };
    },
  };
});

describe("the write handle", () => {
  beforeEach(() => {
    handleMock.opened = 0;
    handleMock.closed = 0;
    handleMock.failWrites = false;
  });

  it("closes the descriptor when the write fails after the open succeeded", async () => {
    const { writeFileAtomic: write } = await import("./atomic.js");
    handleMock.failWrites = true;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        write(join(directory, `failed-${attempt}.txt`), new Uint8Array([1])),
      ).rejects.toBeInstanceOf(FileMechanicsError);
    }

    // Five opens are five closes. The chain that closed only on success was five and none.
    expect(handleMock.opened).toBe(5);
    expect(handleMock.closed).toBe(5);
  });

  it("closes the descriptor when the write succeeds", async () => {
    const { writeFileAtomic: write } = await import("./atomic.js");
    await write(join(directory, "written.txt"), new Uint8Array([1]));

    expect(handleMock.opened).toBeGreaterThan(0);
    expect(handleMock.closed).toBe(handleMock.opened);
  });
});
