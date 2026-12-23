import type { Face } from '../core/types'

/** Fixed capture order (PR-14 scope): U, R, F, D, L, B. */
export const CAPTURE_ORDER: readonly Face[] = ['U', 'R', 'F', 'D', 'L', 'B']

/**
 * Orientation convention (documented here AND surfaced in the scan
 * screen's instruction and top color bar): WHITE on top for the four side faces, BLUE on
 * top for white, GREEN on top for yellow. This is not a free choice: scans go
 * into the facelet string unrotated, so each face must be held exactly as
 * the canonical URFDLB layout (D3) draws it. The original "green on top"
 * convention stored U, R and L rotated, which made real scans unsolvable.
 */
export const TOP_REFERENCE: Readonly<Record<Face, Face>> = {
  U: 'B',
  R: 'U',
  F: 'U',
  D: 'F',
  L: 'U',
  B: 'U',
}

/** "Face 4 of 6", for the face on screen. It only moves on when the user
 *  does, not the moment a face is captured. */
export function faceProgress(face: Face, captured: boolean): string {
  const label = `Face ${CAPTURE_ORDER.indexOf(face) + 1} of ${CAPTURE_ORDER.length}`
  return captured ? `${label} · captured` : label
}

/** Whether this side is held with a different color on top than the side
 *  scanned just before it, which is easy to miss when rolling the cube. */
export function topColorChanged(face: Face, order: readonly Face[]): boolean {
  const previous = order[order.indexOf(face) - 1]
  return previous !== undefined && TOP_REFERENCE[previous] !== TOP_REFERENCE[face]
}
