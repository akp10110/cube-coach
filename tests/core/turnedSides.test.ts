import { describe, expect, it } from 'vitest'
import type { Move } from '../../src/core/types'
import { SOLVED } from '../../src/core/types'
import { applyMoves } from '../../src/core/moves'
import {
  NO_TURNS,
  countBadPieces,
  searchTurns,
  turnNine,
  turnSides,
} from '../../src/core/turnedSides'

const SCRAMBLED = applyMoves(
  SOLVED,
  "R U2 F' L D B2 U' R2 F D' L2 B U R' F2 D2 L' B'".split(' ') as Move[],
)

describe('turnNine', () => {
  it('turns clockwise', () => {
    expect(turnNine([0, 1, 2, 3, 4, 5, 6, 7, 8], 1)).toEqual([6, 3, 0, 7, 4, 1, 8, 5, 2])
    expect(turnNine([0, 1, 2, 3, 4, 5, 6, 7, 8], 4)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  })
})

describe('searchTurns', () => {
  it('undoes any one or two sides held wrongly', () => {
    for (const first of ['U', 'R', 'F'] as const) {
      for (const second of ['D', 'L', 'B'] as const) {
        const held = turnSides(SCRAMBLED, { ...NO_TURNS, [first]: 1, [second]: 2 })
        expect(countBadPieces(held)).toBeGreaterThan(0)
        const { solutions } = searchTurns(held)
        expect(solutions).toEqual([{ ...NO_TURNS, [first]: 3, [second]: 2 }])
      }
    }
  })

  it('finds no turns needed for a possible cube', () => {
    expect(searchTurns(SCRAMBLED).closest).toEqual(NO_TURNS)
  })
})
