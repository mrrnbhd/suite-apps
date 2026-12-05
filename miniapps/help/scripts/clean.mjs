#!/usr/bin/env node
/** Remove generated content and build output for Suite Help's pack. */
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

await Promise.all([
  rm(join(root, ".dev"), { recursive: true, force: true }),
  rm(join(root, ".generated"), { recursive: true, force: true }),
  rm(join(root, "public", "data"), { recursive: true, force: true }),
]);

process.stdout.write("cleaned miniapps/help: .dev, .generated, public/data\n");
