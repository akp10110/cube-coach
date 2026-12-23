import type { Face, FaceletString } from '../core/types'
import {
  CORNER_FACELETS,
  CORNER_NAMES,
  EDGE_FACELETS,
  EDGE_NAMES,
  decodeCorners,
  decodeEdges,
  invalidCornerSlots,
  invalidEdgeSlots,
} from '../core/cubies'
import { countBadPieces, searchTurns, turnedFaces } from '../core/turnedSides'
import { validate } from '../core/validate'
import { FACE_COLOR_NAMES } from '../render/colors'
import { describeIssue } from './describeIssue'

/** More bad pieces than this is not a few misread stickers: sides were held
 *  the wrong way round. Two swapped pairs of stickers give at most four. */
const MAX_MISREAD_PIECES = 4

/** The one thing to tell the user about an impossible cube. */
export interface ReviewProblem {
  message: string
  /** Stickers to outline: a single piece, or nothing. */
  positions: readonly number[]
  /** Sides that look like they were held turned, to offer for rescanning. */
  sides: readonly Face[]
  /** Whole sides don't fit, so asking about single stickers won't help. */
  wholeSides: boolean
}

/** "red", "red and blue", "red, orange and blue". */
export function joinWords(words: readonly string[]): string {
  if (words.length < 2) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/** "The red, orange and blue sides". */
export function nameSides(faces: readonly Face[]): string {
  return `${joinWords(faces.map((face) => FACE_COLOR_NAMES[face]))} ${faces.length === 1 ? 'side' : 'sides'}`
}

function sidesProblem(sides: readonly Face[]): ReviewProblem {
  const [subject, them] =
    sides.length === 0
      ? ["Some sides don't fit together", 'them']
      : [`The ${nameSides(sides)} may be turned`, sides.length === 1 ? 'it' : 'them']
  return {
    message: `${subject}. Rescan ${them} with the top color shown.`,
    positions: [],
    sides,
    wholeSides: true,
  }
}

/**
 * Picks the single most useful thing to say, or null for a possible cube.
 * `fromScan` allows blaming turned sides, which can't happen when painting
 * by hand.
 */
export function findReviewProblem(state: FaceletString, fromScan: boolean): ReviewProblem | null {
  const issue = validate(state).issues[0]
  if (!issue) return null
  const plain = { sides: [], wholeSides: false }

  if (fromScan && issue.kind !== 'bad-color-count' && issue.kind !== 'bad-centers') {
    const badPieces = countBadPieces(state)
    const { solutions, closest, closestBadPieces } = searchTurns(state)
    if (solutions.length > 0) {
      const involved = new Set(solutions.flatMap(turnedFaces))
      return sidesProblem([...involved])
    }
    if (badPieces > MAX_MISREAD_PIECES) {
      return sidesProblem(closestBadPieces <= badPieces / 2 ? turnedFaces(closest) : [])
    }
  }

  if (issue.kind === 'invalid-piece') {
    const pieces: [string, readonly number[]][] = [
      ...invalidCornerSlots(decodeCorners(state)).map((i): [string, readonly number[]] => [
        'corner',
        CORNER_FACELETS[CORNER_NAMES[i]],
      ]),
      ...invalidEdgeSlots(decodeEdges(state)).map((i): [string, readonly number[]] => [
        'edge',
        EDGE_FACELETS[EDGE_NAMES[i]],
      ]),
    ]
    const [kind, positions] = pieces[0]
    const colors = joinWords(positions.map((p) => FACE_COLOR_NAMES[state[p] as Face]))
    return { ...plain, message: `The ${colors} ${kind} can't be right.`, positions }
  }
  return { ...plain, message: describeIssue(issue), positions: [] }
}
