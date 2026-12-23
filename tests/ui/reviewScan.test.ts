import { describe, expect, it } from 'vitest'
import { SOLVED } from '../../src/core/types'
import { facesToFaceletString, lowConfidencePositions } from '../../src/core/facelets'
import { validate } from '../../src/core/validate'
import { applyMoves } from '../../src/core/moves'
import { NO_TURNS, searchTurns, turnSides, turnedFaces } from '../../src/core/turnedSides'
import { findReviewProblem } from '../../src/ui/reviewProblem'
import { startReview, straighten } from '../../src/ui/reviewState'
import { reviewToFaces, stickersToCheck } from '../../src/ui/reviewFaces'

/** A real scan that ended with D7 and B8 holding each other's colors. */
const REAL_MIX_UP =
  'FFURURUBR' + 'UULURBRRU' + 'LLBFFBRUF' + 'BLDDDDUFF' + 'DBBDLLDFD' + 'FRLDBLRBL'

/** A real scan: every color right, but red, orange and blue held turned. */
const REAL_TURNED =
  'FLLDULRFF' + 'BRRBRRLBF' + 'BLUBFDUDL' + 'RFDUDBBDB' + 'DUFLLRRFL' + 'DUUUBRDFU'

describe('straighten', () => {
  it('turns the three sides a real scan had wrong, and nothing else', () => {
    const review = straighten(startReview(REAL_TURNED))
    expect(validate(review.state).ok).toBe(true)
    expect(turnedFaces(review.turns)).toEqual(['R', 'L', 'B'])
    expect(findReviewProblem(review.state, true)).toBeNull()
  })

  it('moves unsure and confirmed stickers along with their side', () => {
    // Red's bottom left (15) belongs top left (9); green (18) stays.
    const review = straighten({
      ...startReview(REAL_TURNED, new Set([15, 18])),
      confirmed: new Set([15]),
    })
    expect([...review.unsure].sort((a, b) => a - b)).toEqual([9, 18])
    expect([...review.confirmed]).toEqual([9])
    expect(review.state[9]).toBe(REAL_TURNED[15])
  })

  it('leaves a possible cube alone', () => {
    const review = startReview(SOLVED)
    expect(straighten(review)).toBe(review)
  })

  it('does not guess when several ways of turning would work', () => {
    // One layer turned from solved, with two sides then held upside down.
    const review = startReview(turnSides(applyMoves(SOLVED, ['R']), { ...NO_TURNS, F: 2, B: 1 }))
    expect(searchTurns(review.state).solutions.length).toBeGreaterThan(1)
    expect(straighten(review)).toBe(review)
    const problem = findReviewProblem(review.state, true)!
    expect(problem.sides).toEqual(expect.arrayContaining(['F', 'B']))
    expect(problem.positions).toEqual([])
  })
})

describe('findReviewProblem', () => {
  it('names and outlines one piece at a time', () => {
    expect(findReviewProblem(REAL_MIX_UP, true)).toMatchObject({
      message: "The white, yellow and orange corner can't be right.",
      positions: [33, 42, 53],
      wholeSides: false,
    })
  })

  it('names the turned sides, without outlines, when a misread hides the answer', () => {
    const misread = REAL_TURNED.replace(/^FL/, 'LF')
    expect(findReviewProblem(misread, true)).toMatchObject({
      message:
        'The red, orange and blue sides may be turned. Rescan them with the top color shown.',
      positions: [],
      sides: ['R', 'L', 'B'],
    })
  })

  it('never talks about turned sides when painting by hand', () => {
    expect(findReviewProblem(REAL_TURNED, false)).toMatchObject({ sides: [], wholeSides: false })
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
