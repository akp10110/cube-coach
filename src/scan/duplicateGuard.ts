import type { Face } from '../core/types'
import { FACE_COLOR_NAMES } from '../render/colors'
import type { HSV } from './colorDetect'
import { classifyColorDebug, colorDistance } from './colorDetect'

/**
 * Duplicate-center guard (tasks.md bug fix): centers are unique on a real
 * cube, so a capture whose center color already belongs to another face in
 * this scan session means the same physical side was presented again —
 * usually a plain user mistake (forgot to rotate the cube). Either way the
 * capture must never be stored under a second face key. Used by
 * `captureEligibility.ts` to gate Confirm on the tap-to-capture freeze-frame.
 */

/** True if `centerColor` already belongs to another already-captured face. */
export function isDuplicateCenter(centerColor: Face, existingCenters: readonly Face[]): boolean {
  return existingCenters.includes(centerColor)
}

/** Two center readings closer than this are treated as the same side. */
const SAME_SIDE_DISTANCE = 0.1

/**
 * True when a center that *classifies* as a duplicate is probably the
 * requested side after all. Before calibration, dim light makes orange read
 * as red, which would refuse a correct orange face with no way to fix it.
 * So let it through if the requested color is the best or second-best match
 * and the reading differs from every center actually measured so far.
 */
export function isLikelyRequestedSide(
  center: HSV,
  expectedFace: Face,
  centroids: Readonly<Record<Face, HSV>>,
  capturedCenters: readonly HSV[],
): boolean {
  const { bestFace, runnerUpFace } = classifyColorDebug(center, centroids)
  if (bestFace !== expectedFace && runnerUpFace !== expectedFace) return false
  return capturedCenters.every((c) => colorDistance(center, c) > SAME_SIDE_DISTANCE)
}

/** "That looks like the orange side again — now show me the side with the
 *  red center." */
export function duplicateCenterMessage(detectedColor: Face, expectedFace: Face): string {
  const detected = FACE_COLOR_NAMES[detectedColor]
  const expected = FACE_COLOR_NAMES[expectedFace]
  return `That looks like the ${detected} side again — now show me the side with the ${expected} center.`
}
