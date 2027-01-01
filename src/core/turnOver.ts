import { FACE_POSITIONS } from './facelets'
import type { Face, FaceletString } from './types'

const COMES_FROM: Readonly<Record<Face, Face>> = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'F', B: 'B' }

/**
 * The same cube turned over in the hands: green still faces you, yellow is
 * now on top. Positions change but letters still name colors, so the center
 * of the top reads 'D' (yellow). Turning is by position, so `applyMove`
 * works as usual and U is still "the top row". Doing it twice undoes it.
 */
export function turnOver(state: FaceletString): FaceletString {
  const turned = [...state]
  for (const face of Object.keys(COMES_FROM) as Face[]) {
    for (let i = 0; i < 9; i++) {
      turned[FACE_POSITIONS[face][i]] = state[FACE_POSITIONS[COMES_FROM[face]][8 - i]]
    }
  }
  return turned.join('')
}
