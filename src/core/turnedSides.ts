import type { Face, FaceletString } from './types'
import { decodeCorners, decodeEdges, invalidCornerSlots, invalidEdgeSlots } from './cubies'
import { FACE_ORDER, faceOf } from './facelets'
import { validate } from './validate'

/** Clockwise quarter turns (0..3) to apply to each side of a scan. */
export type SideTurns = Readonly<Record<Face, number>>

export const NO_TURNS: SideTurns = { U: 0, R: 0, F: 0, D: 0, L: 0, B: 0 }

/** Index a sticker comes from when its side is turned once clockwise. */
const CLOCKWISE = [6, 3, 0, 7, 4, 1, 8, 5, 2]

/** Turns the picture of one side, not the cube's layer: for a side that was
 *  held turned when it was scanned. Works on any nine values. */
export function turnNine<T>(values: readonly T[], turns: number): T[] {
  let result = [...values]
  for (let i = 0; i < turns; i++) result = CLOCKWISE.map((from) => result[from])
  return result
}

export function turnSides(s: FaceletString, turns: SideTurns): FaceletString {
  return FACE_ORDER.map((face) => turnNine(faceOf(s, face), turns[face]).join('')).join('')
}

/** How many pieces can't exist, or appear twice. */
export function countBadPieces(s: FaceletString): number {
  return invalidCornerSlots(decodeCorners(s)).length + invalidEdgeSlots(decodeEdges(s)).length
}

export function turnedFaces(turns: SideTurns): Face[] {
  return FACE_ORDER.filter((face) => turns[face] !== 0)
}

export interface TurnSearch {
  /** Every different possible cube that turning sides can give. */
  solutions: SideTurns[]
  /** The turns that leave the fewest bad pieces, turning as few sides as
   *  possible: the likeliest answer when a misread rules out all of them. */
  closest: SideTurns
  closestBadPieces: number
}

/** Tries all 4^6 ways the six sides could have been held. */
export function searchTurns(s: FaceletString): TurnSearch {
  // A side that looks the same turned is only tried once.
  const options = FACE_ORDER.map((face) => {
    const seen = new Map<string, number>()
    for (let turns = 0; turns < 4; turns++) {
      const colors = turnNine(faceOf(s, face), turns).join('')
      if (!seen.has(colors)) seen.set(colors, turns)
    }
    return [...seen].map(([colors, turns]) => ({ colors, turns }))
  })

  const solutions: SideTurns[] = []
  let closest = NO_TURNS
  let closestBadPieces = Infinity
  let closestTurned = Infinity
  for (const u of options[0])
    for (const r of options[1])
      for (const f of options[2])
        for (const d of options[3])
          for (const l of options[4])
            for (const b of options[5]) {
              const cube = u.colors + r.colors + f.colors + d.colors + l.colors + b.colors
              const bad = countBadPieces(cube)
              if (bad > closestBadPieces) continue
              const turns = {
                U: u.turns,
                R: r.turns,
                F: f.turns,
                D: d.turns,
                L: l.turns,
                B: b.turns,
              }
              const turned = turnedFaces(turns).length
              if (bad < closestBadPieces || turned < closestTurned) {
                closest = turns
                closestBadPieces = bad
                closestTurned = turned
              }
              if (bad === 0 && validate(cube).ok) solutions.push(turns)
            }
  return { solutions, closest, closestBadPieces }
}
