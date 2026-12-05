/**
 * `@suite/go` — the Suite Go module contract.
 *
 * Read `module.ts` first: a domain declares what it claims and the container routes
 * on that declaration without running domain code. `superapp.ts` is what a mounted
 * module is handed, and cannot read a document. `registry.ts` is the routing.
 *
 * There is no export from this package that mentions Planner, Budget or Canvas, and
 * there should never be one. If a future change needs to name a domain to work, the
 * change belongs in that domain's module instead.
 */
export type {
  CaptureHandler,
  CaptureIntent,
  CaptureKind,
  CaptureOutcome,
} from "./capture.js";
export type {
  FrameAnswer,
  FrameControl,
  FrameDocument,
  FrameEnvelope,
  FrameImportedFolder,
  FramePickedFile,
  FrameReply,
  FrameRequest,
  FrameTheme,
} from "./frame.js";
export {
  FRAME_PROTOCOL,
  isFrameControl,
  isFrameEnvelope,
  isFrameReply,
  isWithinFrameBytes,
  MAX_FRAME_BYTES,
} from "./frame.js";
export {
  createFrameChannel,
  createFrameSuperapp,
  type FrameChannel,
  type FrameChannelOptions,
  type FrameSuperapp,
  type FrameSuperappOptions,
  fromBase64,
  toBase64,
} from "./frameClient.js";
export { type FlushOptions, requestFrameFlush } from "./frameControl.js";
export {
  base64ToBytes,
  type DeviceKey,
  deriveMiniappKey,
  deriveMiniappSecretKey,
  FIRST_PARTY_PUBLISHER_ID,
  generateDeviceKey,
  isSafePublisherId,
  MINIAPP_KEY_BYTES,
  MINIAPP_KEY_DERIVATION_LABEL,
  MINIAPP_RECORD_PURPOSES,
  type MiniappIdentityService,
  type MiniappIdentityView,
  type MiniappKey,
  type MiniappRecordPurpose,
  MiniappSigningRefusal,
  miniappIdentityView,
  miniappKeyInfo,
  publicKeyFromSecret,
  signMiniappRecord,
  verifyMiniappRecord,
} from "./identity.js";
export {
  bytesToBase64,
  canonicalManifestBytes,
  checkNetworkPolicy,
  compareMiniappVersions,
  connectSrcPolicy,
  DEFAULT_MINIAPP_RING,
  isMiniappCapability,
  isMiniappRing,
  isSafeMiniappPath,
  MINIAPP_CAPABILITIES,
  MINIAPP_FORMAT,
  MINIAPP_RINGS,
  type MiniappCapability,
  type MiniappFile,
  type MiniappFileMismatch,
  type MiniappIssue,
  type MiniappManifest,
  type MiniappManifestCore,
  type MiniappNetwork,
  type MiniappParse,
  type MiniappPublisher,
  type MiniappRing,
  miniappAllows,
  miniappDocumentSealsNetwork,
  miniappFitsSuperapp,
  miniappMinimumSuperapp,
  miniappRing,
  NETWORK_ORIGIN,
  type NetworkPolicyCheck,
  networkAllowlist,
  parseMiniappManifest,
  type SuperappContract,
  type SuperappFit,
  sha256Hex,
  verifyMiniappFiles,
  verifyMiniappSignature,
} from "./miniapp.js";
export type {
  InstallCleanup,
  ModuleViewProps,
  SuiteGoCapability,
  SuiteGoModule,
  SuiteGoModuleId,
  SuiteGoModuleRegistration,
} from "./module.js";
export { isSuiteGoModuleId } from "./module.js";
export type {
  CaptureResolution,
  DisposeEntry,
  DisposeReport,
  ModuleRegistry,
  RegistrationOutcome,
  RegistrationRejection,
} from "./registry.js";
export { createModuleRegistry, disposeAll } from "./registry.js";
export type {
  ColorScheme,
  CreateDocumentInput,
  DocumentRecord,
  DocumentStore,
  DocumentSummary,
  FileEntry,
  FileFilter,
  FileLock,
  FileOutcome,
  FileReadOptions,
  FileService,
  FileWriteOptions,
  KeyValueStore,
  MiniappFileStoreService,
  ModuleNavigation,
  ModuleRecents,
  ModuleSuperapp,
  NotificationOutcome,
  NotificationPermission,
  NotificationService,
  PersonFileService,
  PickedFile,
  PickedFolder,
  PickedFolderFile,
  RemoveOptions,
  SaveDocumentInput,
  ScheduledNotification,
  ThemeDensity,
  ThemeTokens,
  WriteFileInput,
} from "./superapp.js";
