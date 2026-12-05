/**
 * The pack-side doubles, as one entry point.
 *
 * `@suite/miniapp-runtime/testing` is the workbench's host bridge and the three
 * pack suites' shared doubles: the document store and picker from `fakeHost`,
 * and the full in-memory `PackHost` from `memoryHost`. It is a test surface, not
 * part of the shipped `@suite/miniapp-runtime` entry.
 */
export type { MemoryDocuments, MemoryFiles, MemoryRecents } from "./fakeHost.js";
export { memoryDocuments, memoryFiles, memoryRecents, textOf } from "./fakeHost.js";
export type {
  MemoryCommands,
  MemoryFileTree,
  MemoryLifecycle,
  MemoryMenuBar,
  MemoryNotifications,
  MemoryPackHost,
  MemoryPackHostOptions,
  MemoryProjections,
  MemoryStorage,
} from "./memoryHost.js";
export {
  createMemoryPackHost,
  MEMORY_HOST_CAPABILITIES,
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
} from "./memoryHost.js";
