import { describe, expect, it } from 'vitest'
import { SOLVED } from '../../src/core/types'
import { facesToFaceletString, lowConfidencePositions } from '../../src/core/facelets'
import { validate } from '../../src/core/validate'
import { describeProblemPieces } from '../../src/ui/describeProblemPieces'
import { reviewToFaces, stickersToCheck } from '../../src/ui/reviewFaces'

/** A real scan that ended with D7 and B8 holding each other's colors. */
const REAL_MIX_UP =
  'FFURURUBR' + 'UULURBRRU' + 'LLBFFBRUF' + 'BLDDDDUFF' + 'DBBDLLDFD' + 'FRLDBLRBL'

describe('describeProblemPieces', () => {
  it('names both impossible pieces from a real scan', () => {
    expect(describeProblemPieces(REAL_MIX_UP)).toBe(
      "These pieces can't be right: the white, yellow and orange corner; the green and blue edge. " +
        'Look for them outlined in pink.',
    )
  })

  it('says nothing when every piece is possible', () => {
    expect(describeProblemPieces(SOLVED)).toBeNull()
  })
})

describe('reviewToFaces', () => {
  it('keeps the colors and only what is still unsure', () => {
    const faces = reviewToFaces(REAL_MIX_UP, new Set([33, 52]))
    expect(facesToFaceletString(faces)).toBe(REAL_MIX_UP)
    expect(lowConfidencePositions(faces, 0.5)).toEqual([33, 52])
  })
})

describe('stickersToCheck', () => {
  const REAL = 'FFURURUBR' + 'UULURBRRU' + 'LLBFFBRUF' + 'BLDDDDBFF' + 'DBBDLLDFD' + 'FRLDBLRUL'

  /** Answers every question truthfully until there are none left. */
  function answerAll(scanned: string, unsure: ReadonlySet<number>) {
    const state = [...scanned]
    const confirmed = new Set<number>()
    let next = stickersToCheck(scanned, unsure, confirmed)
    while (next.length > 0) {
      state[next[0]] = REAL[next[0]]
      confirmed.add(next[0])
      next = stickersToCheck(state.join(''), unsure, confirmed)
    }
    return { state: state.join(''), asked: confirmed.size }
  }

  it('asks nothing about a clean scan, and only the unsure ones on a possible cube', () => {
    expect(stickersToCheck(REAL, new Set(), new Set())).toEqual([])
    expect(stickersToCheck(REAL, new Set([5, 12]), new Set([5]))).toEqual([12])
  })

  it('keeps asking until a confident misread is found', () => {
    // U3 and D7 marked unsure; L7 is wrong too, but the scan was sure of it.
    const scanned =
      'FFBRURUBR' + REAL.slice(9, 33) + 'D' + REAL.slice(34, 42) + 'U' + REAL.slice(43)
    const { state } = answerAll(scanned, new Set([2, 33]))
    expect(state).toBe(REAL)
  })

  it('finds any two swapped stickers, unless every piece still looks possible', () => {
    const missed: string[] = []
    let total = 0
    for (let i = 0; i < 54; i++) {
      for (let j = i + 1; j < 54; j++) {
        if (i % 9 === 4 || j % 9 === 4 || REAL[i] === REAL[j]) continue
        const swapped = [...REAL]
        swapped[i] = REAL[j]
        swapped[j] = REAL[i]
        total++
        const { state } = answerAll(swapped.join(''), new Set())
        const left = validate(state).issues[0]?.kind
        if (left) missed.push(left)
      }
    }
    // These can't be pinned to a piece from the colors alone; the screen
    // tells the user to compare or rescan instead.
    const unpinnable = ['permutation-parity', 'corner-orientation', 'edge-orientation']
    expect(missed.filter((kind) => !unpinnable.includes(kind))).toEqual([])
    expect(missed.length / total).toBeLessThan(0.07)
  })
})
