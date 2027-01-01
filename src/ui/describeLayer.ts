import type { Face, Move } from '../core/types'

/**
 * What to do for one move, in everyday words (tasks.md section 9 rule 8).
 * Directions are as seen with white on top and green in front, which is how
 * the picture always shows the cube. "Clockwise" is avoided: it is relative
 * to a side the user may not be looking at, and reads backwards for the
 * back. The front is the one side where a clock makes sense.
 */
export interface LayerDescription {
  /** Side whose center color names it on the user's own cube. */
  colorFace: Face
  headline: string
  arrow: string
  /** Turned twice. Either direction works, so one is always shown. */
  twice: boolean
}

interface Words {
  normal: readonly [headline: string, arrow: string]
  opposite: readonly [headline: string, arrow: string]
}

const WORDS: Readonly<Record<Face, Words>> = {
  U: {
    normal: ['Turn the top row to the left', '←'],
    opposite: ['Turn the top row to the right', '→'],
  },
  D: {
    normal: ['Turn the bottom row to the right', '→'],
    opposite: ['Turn the bottom row to the left', '←'],
  },
  R: {
    normal: ['Turn the right side up', '↑'],
    opposite: ['Turn the right side down', '↓'],
  },
  L: {
    normal: ['Turn the left side down', '↓'],
    opposite: ['Turn the left side up', '↑'],
  },
  F: {
    normal: ['Turn the front like a clock', '↻'],
    opposite: ['Turn the front backwards, against the clock', '↺'],
  },
  B: {
    normal: ['Turn the back row to the left', '←'],
    opposite: ['Turn the back row to the right', '→'],
  },
}

export function describeLayer(move: Move): LayerDescription {
  const colorFace = move[0] as Face
  const [headline, arrow] = WORDS[colorFace][move.endsWith("'") ? 'opposite' : 'normal']
  return { colorFace, headline, arrow, twice: move.endsWith('2') }
}

const CODE_LETTERS: Readonly<Record<Face, string>> = {
  U: 'U is for Up: the top row.',
  D: 'D is for Down: the bottom row.',
  R: 'R is for Right: the right side.',
  L: 'L is for Left: the left side.',
  F: 'F is for Front: the side facing you.',
  B: 'B is for Back: the side facing away from you.',
}

/** Explains a standard cube code such as R' in two short sentences. */
export function explainCode(move: Move): { letter: string; mark: string } {
  const face = move[0] as Face
  const mark = move.endsWith('2')
    ? 'The 2 means turn it two times.'
    : move.endsWith("'")
      ? `The little mark ' means turn it the opposite way to plain ${face}.`
      : 'No mark after it means one normal turn.'
  return { letter: CODE_LETTERS[face], mark }
}
