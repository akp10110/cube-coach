import type { Face, FaceletString } from '../core/types'
import { FACE_ORDER, setFaceletAt } from '../core/facelets'
import type { SideTurns } from '../core/turnedSides'
import { NO_TURNS, searchTurns, turnNine, turnSides } from '../core/turnedSides'
import { validate } from '../core/validate'

/** What the review screen knows about the scan. Stickers are absolute
 *  facelet positions and move along when a side is turned. */
export interface ReviewState {
  state: FaceletString
  unsure: ReadonlySet<number>
  confirmed: ReadonlySet<number>
  /** Turns applied so far, to show each photo the way its side now is. */
  turns: SideTurns
}

function movePositions(positions: ReadonlySet<number>, turns: SideTurns): Set<number> {
  const moved = new Set<number>()
  FACE_ORDER.forEach((face, f) => {
    const flags = Array.from({ length: 9 }, (_, i) => positions.has(f * 9 + i))
    turnNine(flags, turns[face]).forEach((flag, i) => {
      if (flag) moved.add(f * 9 + i)
    })
  })
  return moved
}

/** Turns sides that were held wrongly, if exactly one way of doing so gives
 *  a possible cube. With several it would be a guess: nothing changes. */
export function straighten(review: ReviewState): ReviewState {
  const issue = validate(review.state).issues[0]
  if (!issue || issue.kind === 'bad-color-count' || issue.kind === 'bad-centers') return review
  const { solutions } = searchTurns(review.state)
  if (solutions.length !== 1) return review
  const [turns] = solutions
  return {
    state: turnSides(review.state, turns),
    unsure: movePositions(review.unsure, turns),
    confirmed: movePositions(review.confirmed, turns),
    turns: Object.fromEntries(
      FACE_ORDER.map((face) => [face, (review.turns[face] + turns[face]) % 4]),
    ) as Record<Face, number>,
  }
}

export function startReview(
  state: FaceletString,
  unsure: ReadonlySet<number> = new Set(),
): ReviewState {
  return { state, unsure, confirmed: new Set(), turns: NO_TURNS }
}

export function setReviewSticker(
  review: ReviewState,
  face: Face,
  index: number,
  color: Face,
): ReviewState {
  return {
    ...review,
    state: setFaceletAt(review.state, face, index, color),
    confirmed: new Set(review.confirmed).add(FACE_ORDER.indexOf(face) * 9 + index),
  }
}
