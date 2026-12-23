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
import { FACE_COLOR_NAMES } from '../render/colors'

function joinWords(words: readonly string[]): string {
  if (words.length < 2) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/** Names every piece that can't exist (or appears twice) by its colors, so
 *  the user knows what to look for: "the white, orange and yellow corner".
 *  Null when all pieces are possible. */
export function describeProblemPieces(state: FaceletString): string | null {
  const colors = (positions: readonly number[]) =>
    joinWords(positions.map((p) => FACE_COLOR_NAMES[state[p] as Face]))
  const pieces = [
    ...invalidCornerSlots(decodeCorners(state)).map(
      (i) => `the ${colors(CORNER_FACELETS[CORNER_NAMES[i]])} corner`,
    ),
    ...invalidEdgeSlots(decodeEdges(state)).map(
      (i) => `the ${colors(EDGE_FACELETS[EDGE_NAMES[i]])} edge`,
    ),
  ]
  if (pieces.length === 0) return null
  const [subject, noun] =
    pieces.length === 1 ? ["This piece can't", 'it'] : ["These pieces can't", 'them']
  return `${subject} be right: ${pieces.join('; ')}. Look for ${noun} outlined in pink.`
}
