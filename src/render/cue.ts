import type { Face, Move } from '../core/types'

/**
 * Pure geometry and timing for the move-guidance cue (tasks.md section 9
 * rules 7/8): where the arrow runs and how the demo plays.
 * `MOVE_AXIS`/`angleForMove` are the single source of truth for a move's
 * rotation axis/direction; tests hold the arrow to them.
 */

export type MoveAxis = 'x' | 'y' | 'z'

const HALF_PI = Math.PI / 2

/**
 * Which grid layer each face's turn affects and the signed radians of a
 * clockwise-viewed-from-outside quarter turn. See CubeRenderer's coordinate
 * system: x:-1=L/+1=R, y:-1=D/+1=U, z:-1=B/+1=F. Faces whose outward normal
 * is the POSITIVE axis direction (U/R/F) turn -90 deg for a clockwise
 * quarter; NEGATIVE-normal faces (D/L/B) turn +90 deg — mirror images of
 * the same physical turn.
 */
export const MOVE_AXIS: Readonly<
  Record<Face, { axis: MoveAxis; layer: -1 | 1; quarterAngle: number }>
> = {
  U: { axis: 'y', layer: 1, quarterAngle: -HALF_PI },
  D: { axis: 'y', layer: -1, quarterAngle: HALF_PI },
  R: { axis: 'x', layer: 1, quarterAngle: -HALF_PI },
  L: { axis: 'x', layer: -1, quarterAngle: HALF_PI },
  F: { axis: 'z', layer: 1, quarterAngle: -HALF_PI },
  B: { axis: 'z', layer: -1, quarterAngle: HALF_PI },
}

export const AXIS_INDEX: Readonly<Record<MoveAxis, 0 | 1 | 2>> = { x: 0, y: 1, z: 2 }

export function angleForMove(move: Move): { axis: MoveAxis; layer: -1 | 1; angle: number } {
  const face = move[0] as Face
  const modifier = move.slice(1)
  const spec = MOVE_AXIS[face]
  const angle =
    modifier === '2'
      ? spec.quarterAngle * 2
      : modifier === "'"
        ? -spec.quarterAngle
        : spec.quarterAngle
  return { axis: spec.axis, layer: spec.layer, angle }
}

export interface ArcPoint {
  x: number
  y: number
  z: number
}

/** Just outside the sticker surface, so the arrow sits on the cube. */
const ARROW_DISTANCE = 1.57

/**
 * Where the arrow runs for `move`, tail first. It is drawn on a part of the
 * moving row that shows from the guide view (white on top, green in front,
 * red on the right), never on a hidden side: the bottom, left and back sides
 * are half of all moves and their own faces can't be seen.
 */
export function arrowPath(move: Move): ArcPoint[] {
  const at = (x: number, y: number, z: number): ArcPoint => ({ x, y, z })
  const s = ARROW_DISTANCE
  const clockwise: Record<Face, () => ArcPoint[]> = {
    U: () => [at(1.25, 1, s), at(-1.3, 1, s)],
    D: () => [at(-1.25, -1, s), at(1.3, -1, s)],
    R: () => [at(1, -1.25, s), at(1, 1.3, s)],
    L: () => [at(-1, 1.25, s), at(-1, -1.3, s)],
    // Seen straight on, so a real curve; most of a circle, like a clock hand.
    F: () =>
      Array.from({ length: 31 }, (_, i) => {
        const angle = ((215 - i * 8) * Math.PI) / 180
        return at(1.05 * Math.cos(angle), 1.05 * Math.sin(angle), s)
      }),
    // Up the back edge of the right side, then across the back of the top.
    B: () => [at(s, -0.9, -1), at(s, s, -1), at(-1.3, s, -1)],
  }
  const path = clockwise[move[0] as Face]()
  return move.endsWith("'") ? path.reverse() : path
}

const DEMO_TURN_MS = 1100
const DEMO_PAUSE_MS = 400
const DEMO_HOLD_MS = 1400
const DEMO_FADE_MS = 600

/** 'before' shows the cube as it is now, 'after' how it looks once turned. */
export type DemoPhase = 'before' | 'turning' | 'after'

export interface DemoFrame {
  /** Quarter turns done so far, 0..2, eased. */
  quarters: number
  /** Which turn of a double is being shown; 0 otherwise. */
  count: 0 | 1 | 2
  phase: DemoPhase
  /** Of the whole picture, for fading back to where it started. */
  opacity: number
  done: boolean
}

/** One showing of an upcoming move, `elapsedMs` after it was asked for. A
 *  double is two separate turns with a pause, so it can be counted. It
 *  fades back at the end: turning back would look like one more move. */
export function demoFrame(move: Move, elapsedMs: number): DemoFrame {
  const turns = move.endsWith('2') ? 2 : 1
  const second = DEMO_TURN_MS + DEMO_PAUSE_MS
  const turnedAt = turns === 2 ? second + DEMO_TURN_MS : DEMO_TURN_MS
  const fade = Math.max(0, Math.min(1, (elapsedMs - turnedAt - DEMO_HOLD_MS) / DEMO_FADE_MS))
  if (fade >= 0.5) {
    return { quarters: 0, count: 0, phase: 'before', opacity: 2 * fade - 1, done: fade === 1 }
  }
  const turned = (start: number): number => {
    const k = Math.max(0, Math.min(1, (elapsedMs - start) / DEMO_TURN_MS))
    return k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
  }
  return {
    quarters: turned(0) + (turns === 2 ? turned(second) : 0),
    count: turns === 1 ? 0 : elapsedMs < second ? 1 : 2,
    phase: elapsedMs < turnedAt ? 'turning' : 'after',
    opacity: 1 - 2 * fade,
    done: false,
  }
}
