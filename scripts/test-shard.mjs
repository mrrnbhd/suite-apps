#!/usr/bin/env node
/**
 * Run a row's test command under one shard of the gate (#693).
 *
 * The gate exports `SUITE_GATE_SHARD` as `<index>/<count>` before it runs a
 * sharded row; this wrapper appends Vitest's own `--shard` to the command. It
 * validates the value first: a malformed shard must fail rather than run the
 * whole suite and call it a partition.
 *
 * Without the variable the command is unchanged, so `pnpm test`, an editor's
 * test runner and a full gate still run every test file.
 *
 * Usage (in a package's `test` script):
 *   node ../../scripts/test-shard.mjs vitest run --project unit
 */
import { spawnSync } from "node:child_process";
import { parseShard } from "./lib/shard.mjs";

const command = process.argv.slice(2);
if (command.length === 0) {
  process.stderr.write("test-shard: nothing to run; pass the test command\n");
  process.exit(2);
}

const args = command.slice(1);
const requested = (process.env.SUITE_GATE_SHARD ?? "").trim();
if (requested.length > 0) {
  const shard = parseShard(requested);
  if (!shard.ok) {
    process.stderr.write(`test-shard: ${shard.reason}\n`);
    process.exit(2);
  }
  args.push("--shard", `${shard.index}/${shard.count}`);
  process.stderr.write(`test-shard: ${command[0]} shard ${shard.index}/${shard.count}\n`);
}

const result = spawnSync(command[0], args, { stdio: "inherit", env: process.env });
if (result.error !== undefined) {
  process.stderr.write(`test-shard: could not run ${command[0]}: ${result.error.message}\n`);
  process.exit(1);
}
process.exit(result.status ?? 1);
