import { EDGE_FACELETS } from '../../cubies'
import { FACE_POSITIONS } from '../../facelets'
import { applyMove } from '../../moves'
import type { Face, FaceletString, Move } from '../../types'

/**
 * Step 1 of the lessons: the white cross by way of a daisy (tasks.md PR-39).
 * Every state here is turned over (`turnOver`): yellow on top, green in
 * front. White edges are first brought up around the yellow middle as
 * "petals", then each is lined up with its own side and pushed down.
 *
 * Each petal comes from trying one short, fixed pattern of turns and keeping
 * the simplest that works, so there is always a reason to give for a turn.
 */

/** Why a turn is made, for the lesson to put into words. */
export type TurnReason =
  | 'make-room' // an empty spot comes round to where the petal will go
  | 'bring-round' // the bottom row brings the piece to an easier side
  | 'loosen' // the piece can't go up yet; this puts it where it can
  | 'lift'
  | 'lift-from-below' // its white sticker is underneath
  | 'line-up'
  | 'push-down'

export interface LessonTurn {
  move: Move
  reason: TurnReason
}

/** The turns that deal with one white edge, named by its other color. */
export interface LessonStep {
  color: Face
  turns: LessonTurn[]
}

type Side = 'F' | 'R' | 'B' | 'L'
const SIDES: readonly Side[] = ['F', 'R', 'L', 'B']
const AMOUNTS = ['', "'", '2'] as const
/** No turn, or the top (or bottom) row by any amount. */
const optional = (face: 'U' | 'D'): (Move | null)[] => [null, face, `${face}'`, `${face}2`]
const SIDE_TURNS: readonly Move[] = SIDES.flatMap((s) => AMOUNTS.map((a) => `${s}${a}` as Move))

const middle = (state: FaceletString, face: Face) => state[FACE_POSITIONS[face][4]] as Face

/** Where a white edge's two stickers are, as positions in the state. */
export function findWhiteEdge(state: FaceletString, color: Face): { white: number; other: number } {
  for (const [a, b] of Object.values(EDGE_FACELETS)) {
    if (state[a] === 'U' && state[b] === color) return { white: a, other: b }
    if (state[b] === 'U' && state[a] === color) return { white: b, other: a }
  }
  throw new Error(`No white edge with ${color}`)
}

const isOn = (position: number, face: Face) => FACE_POSITIONS[face].includes(position)

export const isPetal = (state: FaceletString, color: Face) =>
  isOn(findWhiteEdge(state, color).white, 'U')

/** In the finished cross: white underneath, its other color on its own side. */
export function isHome(state: FaceletString, color: Face): boolean {
  const { white, other } = findWhiteEdge(state, color)
  return (
    isOn(white, 'D') && SIDES.some((side) => isOn(other, side) && middle(state, side) === color)
  )
}

export const isCrossDone = (state: FaceletString) => SIDES.every((color) => isHome(state, color))

const count = (state: FaceletString, test: typeof isPetal) =>
  SIDES.filter((color) => test(state, color)).length

/** Fewer turns first; then sides that are easy to see and turns done once. */
function effort(moves: readonly Move[]): number {
  return moves.reduce(
    (sum, m) => sum + 10 + (m[0] === 'B' ? 6 : m[0] === 'L' ? 1 : 0) + (m.endsWith('2') ? 3 : 0),
    0,
  )
}

/** Tries every filling of `pattern`, and returns the easiest one that is `good`. */
function easiest(
  state: FaceletString,
  pattern: readonly (readonly (Move | null)[])[],
  good: (state: FaceletString) => boolean,
): Move[] | null {
  let best: Move[] | null = null
  const fill = (from: FaceletString, at: number, moves: Move[]): void => {
    if (best && effort(moves) >= effort(best)) return
    if (at === pattern.length) {
      if (good(from)) best = moves
      return
    }
    for (const move of pattern[at]) {
      if (move) fill(applyMove(from, move), at + 1, [...moves, move])
      else fill(from, at + 1, moves)
    }
  }
  fill(state, 0, [])
  return best
}

/** Turns that leave the daisy with one more petal than before. */
function nextPetal(state: FaceletString): Move[] {
  const petals = count(state, isPetal)
  const addsPetal = (s: FaceletString) => count(s, isPetal) > petals
  const moves =
    easiest(state, [optional('D'), optional('U'), SIDE_TURNS], addsPetal) ??
    easiest(state, [optional('U'), SIDE_TURNS, optional('U'), SIDE_TURNS], addsPetal)
  if (!moves) throw new Error('No way to add a petal')
  return moves
}

/**
 * Brings up white edges until there are four petals, even if one happens to
 * be home already: the learner has to end up with the daisy in the goal
 * picture. Only a cross that is partly made from a full daisy is left alone.
 */
export function planDaisy(start: FaceletString): LessonStep[] {
  if (SIDES.every((color) => isPetal(start, color) || isHome(start, color))) return []
  const steps: LessonStep[] = []
  let state = start
  while (count(state, isPetal) < 4) {
    const moves = nextPetal(state)
    const after = moves.reduce(applyMove, state)
    const color = SIDES.find((c) => isPetal(after, c) && !isPetal(state, c)) as Face
    const turns = moves.map((move, i): LessonTurn => {
      if (move[0] === 'U') return { move, reason: 'make-room' }
      if (move[0] === 'D') return { move, reason: 'bring-round' }
      if (i < moves.length - 1) return { move, reason: 'loosen' }
      const before = moves.slice(0, i).reduce(applyMove, state)
      const below = isOn(findWhiteEdge(before, color).white, 'D')
      return { move, reason: below ? 'lift-from-below' : 'lift' }
    })
    steps.push({ color, turns })
    state = after
  }
  return steps
}

/** Lines each petal up with its own middle and pushes it down. */
export function planCross(start: FaceletString): LessonStep[] {
  const steps: LessonStep[] = []
  let state = start
  while (!isCrossDone(state)) {
    const home = count(state, isHome)
    const pushes = SIDES.map((side) => `${side}2` as Move)
    const moves = easiest(state, [optional('U'), pushes], (s) => count(s, isHome) > home)
    if (!moves) throw new Error('No petal can be pushed down')
    const after = moves.reduce(applyMove, state)
    const color = SIDES.find((c) => isHome(after, c) && !isHome(state, c)) as Face
    steps.push({
      color,
      turns: moves.map((move) => ({ move, reason: move[0] === 'U' ? 'line-up' : 'push-down' })),
    })
    state = after
  }
  return steps
}
