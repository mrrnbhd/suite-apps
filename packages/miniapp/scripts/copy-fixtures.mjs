import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
await mkdir(join(packageRoot, "dist", "screens", "fixtures"), { recursive: true });
await copyFile(
  join(packageRoot, "src", "screens", "fixtures", "home.screen.json"),
  join(packageRoot, "dist", "screens", "fixtures", "home.screen.json"),
);
