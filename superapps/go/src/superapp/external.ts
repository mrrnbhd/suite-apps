/**
 * Open a link outside the miniapp.
 *
 * A miniapp may name an http(s) address, and the platform decides what handles it.
 * Nothing else is opened: a `javascript:`, `file:` or `intent:` URL from a
 * miniapp is a way out of the contract, not a link, and it is refused in words.
 */
export async function openExternalUrl(url: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("that is not a link this superapp can open");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("only http and https links can be opened outside the miniapp");
  }
  // The opened page must not get a handle back into the miniapp's window, which
  // would be a second bridge nobody declared. `noopener` is set on the window
  // rather than in the feature string because that string makes `window.open`
  // return null even when the link did open.
  const opened = window.open(parsed.href, "_blank");
  if (opened === null) throw new Error("this device did not open the link");
  opened.opener = null;
}
