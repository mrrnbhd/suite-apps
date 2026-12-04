import { describe, expect, it, vi } from "vitest";
import { isTransientFsError, retryFs } from "./fsRetry.js";

function coded(code: string): Error & { code: string } {
  return Object.assign(new Error(`${code}: busy`), { code });
}

describe("isTransientFsError", () => {
  it("recognizes the Windows sharing codes", () => {
    for (const code of ["EBUSY", "EPERM", "EACCES", "ENOTEMPTY"]) {
      expect(isTransientFsError(coded(code))).toBe(true);
    }
  });

  it("refuses an ordinary error or a malformed one", () => {
    expect(isTransientFsError(coded("ENOENT"))).toBe(false);
    expect(isTransientFsError(new Error("no code"))).toBe(false);
    expect(isTransientFsError(null)).toBe(false);
  });
});

describe("retryFs", () => {
  it("retries a sharing violation and returns the eventual result", async () => {
    const sleep = vi.fn<(delay: number) => Promise<void>>(async () => undefined);
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(coded("EBUSY"))
      .mockRejectedValueOnce(coded("EPERM"))
      .mockResolvedValueOnce("done");

    await expect(retryFs(operation, { sleep })).resolves.toBe("done");
    expect(operation).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([delay]) => delay)).toEqual([50, 100]);
  });

  it("does not retry a real error", async () => {
    const sleep = vi.fn(async () => undefined);
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(coded("ENOENT"));

    await expect(retryFs(operation, { sleep })).rejects.toMatchObject({ code: "ENOENT" });
    expect(operation).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("stops after the attempt budget and rethrows the last error", async () => {
    const sleep = vi.fn(async () => undefined);
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(coded("EBUSY"));

    await expect(retryFs(operation, { attempts: 3, sleep })).rejects.toMatchObject({
      code: "EBUSY",
    });
    expect(operation).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("caps the backoff", async () => {
    const sleep = vi.fn<(delay: number) => Promise<void>>(async () => undefined);
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(coded("EBUSY"))
      .mockRejectedValueOnce(coded("EBUSY"))
      .mockRejectedValueOnce(coded("EBUSY"))
      .mockRejectedValueOnce(coded("EBUSY"))
      .mockResolvedValueOnce("done");

    await retryFs(operation, { sleep, baseDelayMs: 100, maxDelayMs: 250 });
    expect(sleep.mock.calls.map(([delay]) => delay)).toEqual([100, 200, 250, 250]);
  });
});
