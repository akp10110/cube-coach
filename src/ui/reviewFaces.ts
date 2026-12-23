import type { Face, FaceletString, FaceScan } from '../core/types'
import { FACE_ORDER, FACE_POSITIONS, faceOf } from '../core/facelets'
import {
  CORNER_FACELETS,
  CORNER_NAMES,
  EDGE_FACELETS,
  EDGE_NAMES,
  decodeCorners,
  decodeEdges,
} from '../core/cubies'
import { localizeIssue, validate } from '../core/validate'

/** Turns the review screen's current colors back into scanned faces, so
 *  fixes and confirmations survive rescanning one face. */
export function reviewToFaces(
  state: FaceletString,
  unsure: ReadonlySet<number>,
): Record<Face, FaceScan> {
  return Object.fromEntries(
    FACE_ORDER.map((face) => [
      face,
      {
        colors: faceOf(state, face),
        confidence: FACE_POSITIONS[face].map((position) => (unsure.has(position) ? 0 : 1)),
      },
    ]),
  ) as Record<Face, FaceScan>
}

/** Every sticker on a piece that can't exist or appears more than once. With
 *  a duplicate, either copy may be the misread one, so both count. */
function suspectPieceStickers(state: FaceletString): number[] {
  const pieces = [
    ...decodeCorners(state).map(({ name }, i) => ({
      name,
      positions: CORNER_FACELETS[CORNER_NAMES[i]] as readonly number[],
    })),
    ...decodeEdges(state).map(({ name }, i) => ({
      name,
      positions: EDGE_FACELETS[EDGE_NAMES[i]] as readonly number[],
    })),
  ]
  return pieces
    .filter(
      ({ name }) => name === undefined || pieces.filter((other) => other.name === name).length > 1,
    )
    .flatMap(({ positions }) => positions)
}

/**
 * The stickers to ask the user about, in order: the ones the scan was unsure
 * of, then, while the cube is still impossible, any other sticker that could
 * be the cause. A confident misread is never marked unsure, so stopping at
 * the unsure ones could leave an error on screen with nothing left to answer.
 */
export function stickersToCheck(
  state: FaceletString,
  unsure: ReadonlySet<number>,
  confirmed: ReadonlySet<number>,
): number[] {
  const { issues } = validate(state)
  const suspects = new Set<number>()
  const overused = new Set<string>()
  if (issues.length > 0) {
    // Fixing one sticker of a mix-up leaves a color used ten times, which
    // hides the impossible pieces from `validate()`; look for them anyway.
    const positions = [...suspectPieceStickers(state), ...localizeIssue(state, issues[0])]
    for (const position of positions) suspects.add(position)
    for (const issue of issues) {
      if (issue.kind === 'bad-color-count' && issue.count > 9) overused.add(issue.face)
    }
  }
  const isOverused = (position: number) => overused.has(state[position])
  const ordered = [
    ...[...unsure].filter((position) => suspects.has(position)),
    ...unsure,
    ...[...suspects].filter(isOverused),
    ...Array.from(state, (_, position) => position).filter(isOverused),
    ...suspects,
  ]
  return [...new Set(ordered)].filter((position) => position % 9 !== 4 && !confirmed.has(position))
}
