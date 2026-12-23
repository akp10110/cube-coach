import type { Face } from '../core/types'
import { FACE_COLOR_NAMES } from '../render/colors'

/** Fixed capture order (PR-14 scope): U, R, F, D, L, B. */
export const CAPTURE_ORDER: readonly Face[] = ['U', 'R', 'F', 'D', 'L', 'B']

/**
 * Orientation convention (documented here AND surfaced verbatim in the scan
 * screen's instruction line): WHITE on top for the four side faces, BLUE on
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

/** "Hold the white center facing the camera, blue center on top." */
export function holdInstruction(face: Face): string {
  const facingName = FACE_COLOR_NAMES[face]
  const topName = FACE_COLOR_NAMES[TOP_REFERENCE[face]]
  return `Hold the ${facingName} center facing the camera, ${topName} center on top.`
}
