/**
 * A generated data file beside the pack entry.
 *
 * The same archive is served from a directory on Desk and from Capacitor's file
 * proxy at `https://localhost/_capacitor_file_/...` on Go. An absolute
 * `/data/docs.json` asks the host root and 404s on Go; a URL relative to the
 * wrapper page follows the entry on both hosts. `document.baseURI` is the
 * wrapper (`__suite-host.html`) on Go and the pack entry on Desk.
 */
export function dataUrl(file: string): string {
  const clean = file.replace(/^\/+/u, "").replace(/^data\//u, "");
  return new URL(`./data/${clean}`, document.baseURI).href;
}
