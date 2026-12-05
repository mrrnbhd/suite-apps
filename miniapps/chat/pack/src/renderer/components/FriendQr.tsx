import { qrMatrix } from "@suite/sync";

/**
 * A friend link as a QR, from the matrix `@suite/sync` already owns.
 *
 * The payload is the link the dialog also shows as text, so a scan and a paste
 * add the same contact. QR modules need true black on true white to scan, so the
 * two colours are literal here rather than theme roles.
 */
export function FriendQr({ payload }: { readonly payload: string }) {
  if (payload.length === 0) return null;
  const matrix = qrMatrix(payload);

  const border = 4;
  const dimension = matrix.size + border * 2;
  let path = "";
  matrix.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === "1") path += `M${x + border} ${y + border}h1v1h-1z`;
    }
  });

  return (
    <svg
      role="img"
      aria-label={`Friend link QR code: ${payload}`}
      data-testid="friend-qr"
      data-payload={payload}
      viewBox={`0 0 ${dimension} ${dimension}`}
      shapeRendering="crispEdges"
      className="h-24 w-24 shrink-0 rounded-sm bg-white p-1"
    >
      <rect width={dimension} height={dimension} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
