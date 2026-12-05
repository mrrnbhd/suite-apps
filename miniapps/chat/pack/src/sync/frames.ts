/**
 * What a device does with the next numbered frame.
 *
 * The relay numbers frames in one log; the cursor is the last position this device
 * applied. An index at or below it is a replay and changes nothing. The next index
 * is applied. Anything beyond it means a frame is missing, and the answer is to ask
 * for it rather than to skip ahead.
 */
export type FrameDecision =
  | { readonly kind: "apply" }
  | { readonly kind: "replay" }
  | { readonly kind: "gap"; readonly missingFrom: number };

export function decideFrame(cursor: number | null, index: number): FrameDecision {
  if (!Number.isInteger(index) || index < 0) return { kind: "replay" };
  if (cursor === null) {
    return index === 0 ? { kind: "apply" } : { kind: "gap", missingFrom: 0 };
  }
  if (index <= cursor) return { kind: "replay" };
  if (index === cursor + 1) return { kind: "apply" };
  return { kind: "gap", missingFrom: cursor + 1 };
}
