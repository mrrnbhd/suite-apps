/**
 * A shard request from the gate or a row's test wrapper.
 *
 * `--shard <index>/<count>` is the runner's own shard argument, not a split this
 * repository invents. Vitest assigns every test file a SHA-1 hash of its path,
 * sorts by that hash and slices the range, so the same file set lands in the
 * same shard on every machine. The gate validates the value once and every
 * caller gets the same rule.
 */

/**
 * Parse `<index>/<count>`.
 *
 * Returns `{ ok: true, index, count }`, or `{ ok: false, reason }` so a caller
 * can fail loudly instead of silently running the whole suite.
 */
export function parseShard(text) {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/u.exec(text ?? "");
  if (match === null) {
    return {
      ok: false,
      reason: `--shard wants <index>/<count>, got ${text === null ? "nothing" : JSON.stringify(text)}`,
    };
  }
  const index = Number(match[1]);
  const count = Number(match[2]);
  if (index > count) {
    return { ok: false, reason: `--shard ${text}: index ${index} is past the ${count} shards` };
  }
  return { ok: true, index, count };
}
