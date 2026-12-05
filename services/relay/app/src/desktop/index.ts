// The relay app is retired and cannot import another app. These three pure
// helpers mirror Suite Desk's own Electron policy, which folded into
// `superapps/desk/src/desktop`.
export { type DesktopCspOptions, desktopCsp, scriptSrcDirective } from "./csp.js";
export {
  type ProtocolAsset,
  type ProtocolAssetOptions,
  resolveProtocolAsset,
} from "./protocol.js";
export { isTrustedSender, originKey } from "./trust.js";
