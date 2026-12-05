/**
 * The shared in-memory host services, plus nothing Planner-specific.
 *
 * The double lives in `@suite/miniapp-runtime` so all three pack suites prove the
 * same contract. This file stays so the pack's own tests import a local name.
 */
export {
  type MemoryDocuments,
  type MemoryFiles,
  type MemoryRecents,
  memoryDocuments,
  memoryFiles,
  memoryRecents,
  textOf,
} from "@suite/miniapp-runtime";
