/**
 * The miniapp-side doubles, as one entry point.
 *
 * `@suite/miniapp-runtime/testing` is the workbench's superapp bridge and the three
 * miniapp suites' shared doubles: the document store and picker from `fakeSuperapp`,
 * and the full in-memory `SuperappServices` from `memorySuperapp`. It is a test surface, not
 * part of the shipped `@suite/miniapp-runtime` entry.
 */
export type { MemoryDocuments, MemoryFiles, MemoryRecents } from "./fakeSuperapp.js";
export { memoryDocuments, memoryFiles, memoryRecents, textOf } from "./fakeSuperapp.js";
export type {
  MemoryCommands,
  MemoryFileTree,
  MemoryLifecycle,
  MemoryMenuBar,
  MemoryNotifications,
  MemoryProjections,
  MemoryStorage,
  MemorySuperappServices,
  MemorySuperappServicesOptions,
} from "./memorySuperapp.js";
export {
  createMemorySuperappServices,
  MEMORY_SUPERAPP_CAPABILITIES,
  memoryCommands,
  memoryDocumentRecord,
  memoryFileTree,
  memoryIdentity,
  memoryIdentityService,
  memoryLifecycle,
  memoryMenuBar,
  memoryNotifications,
  memoryProjections,
  memoryRecent,
  memoryStorage,
  memoryTheme,
} from "./memorySuperapp.js";
