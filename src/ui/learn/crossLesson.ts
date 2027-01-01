import { EDGE_FACELETS } from '../../core/cubies'
import { applyMove } from '../../core/moves'
import { findWhiteEdge, planCross, planDaisy } from '../../core/solvers/lbl/daisy'
import type { LessonStep, TurnReason } from '../../core/solvers/lbl/daisy'
import { turnOver } from '../../core/turnOver'
import type { Face, FaceletString, Move } from '../../core/types'
import { SOLVED } from '../../core/types'
import { FACE_COLOR_NAMES, UNIMPORTANT } from '../../render/colors'
import type { CubeMark } from './LessonCube'

/** One screen of a lesson: the cube before the turn, and the turn. */
export interface LessonFrame {
  state: FaceletString
  move: Move
  /** Why this turn, in a few words. */
  why: string
  marks: readonly CubeMark[]
  /** Which of the 4 petals this turn is for. */
  piece: number
  /** All the turns for this piece, and which one this is. */
  moves: readonly Move[]
  at: number
}

/** In words. A piece that shows is ringed; otherwise say that it's hidden. */
const WHY: Readonly<
  Record<TurnReason, (color: string, isRinged: boolean, whiteShows: boolean) => string>
> = {
  'make-room': () => 'This makes room for the next petal.',
  'bring-round': (_, isRinged) =>
    isRinged
      ? 'This brings the ringed piece to a better place.'
      : 'A white sticker is hiding at the back. This brings it closer.',
  loosen: (_, isRinged) =>
    isRinged
      ? 'This gets the ringed piece ready to go up.'
      : 'A white sticker is hiding at the back. This gets it ready to go up.',
  lift: (_, isRinged, whiteShows) =>
    whiteShows
      ? 'The ringed white sticker goes up to the top.'
      : isRinged
        ? 'White is on the other side of the ringed piece. This brings it to the top.'
        : 'A white sticker is hiding at the back. This brings it to the top.',
  'lift-from-below': (_, isRinged) =>
    `White is hiding underneath${isRinged ? ' the ringed piece' : ', at the back'}. Tip your cube to peek.`,
  'line-up': (color) => `Line up the ${color} petal with the ${color} middle.`,
  'push-down': (color) => `The ${color} petal matches! Push it down to the bottom.`,
}

/** Rings the piece on a side that shows: its white sticker if possible. */
export function ringEdge(state: FaceletString, color: Face): CubeMark[] {
  const { white, other } = findWhiteEdge(state, color)
  const shown = [white, other].find((position) => position < 27)
  if (shown === undefined) return []
  return [{ face: (['U', 'R', 'F'] as const)[Math.floor(shown / 9)], index: shown % 9 }]
}

function frames(start: FaceletString, steps: readonly LessonStep[]): LessonFrame[] {
  let state = start
  return steps.flatMap(({ color, turns }, i) =>
    turns.map(({ move, reason }, at) => {
      const marks = ringEdge(state, color)
      const whiteShows = findWhiteEdge(state, color).white < 27
      const frame: LessonFrame = {
        state,
        move,
        why: WHY[reason](FACE_COLOR_NAMES[color], marks.length > 0, whiteShows),
        marks,
        // Petals that were there from the start count as done.
        piece: 4 - steps.length + i + 1,
        moves: turns.map((turn) => turn.move),
        at,
      }
      state = applyMove(state, move)
      return frame
    }),
  )
}

export interface CrossLesson {
  daisy: readonly LessonFrame[]
  /** The learner's cube once the petals are up. */
  daisyDone: FaceletString
  cross: readonly LessonFrame[]
  crossDone: FaceletString
}

/** Every turn from the learner's own cube, white on top, to a white cross. */
export function buildCrossLesson(cube: FaceletString): CrossLesson {
  const start = turnOver(cube)
  const play = (state: FaceletString, steps: readonly LessonStep[]) =>
    steps.flatMap((step) => step.turns).reduce((s, turn) => applyMove(s, turn.move), state)
  const daisySteps = planDaisy(start)
  const daisyDone = play(start, daisySteps)
  const crossSteps = planCross(daisyDone)
  return {
    daisy: frames(start, daisySteps),
    daisyDone,
    cross: frames(daisyDone, crossSteps),
    crossDone: play(daisyDone, crossSteps),
  }
}

/** `state` with only the middles and the stickers at `positions` in color. */
const highlight = (state: FaceletString, positions: readonly number[]) =>
  [...state].map((c, i) => (i % 9 === 4 || positions.includes(i) ? c : UNIMPORTANT)).join('')

const TOP_EDGES = [1, 3, 5, 7]

/** Goal pictures: yellow on top with white petals, and the cross from its white side. */
export const DAISY_GOAL = highlight(
  [...turnOver(SOLVED)].map((c, i) => (TOP_EDGES.includes(i) ? 'U' : c)).join(''),
  TOP_EDGES,
)
export const CROSS_GOAL = highlight(
  SOLVED,
  (['UF', 'UR', 'UB', 'UL'] as const).flatMap((edge) => [...EDGE_FACELETS[edge]]),
)
