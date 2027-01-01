import { describe, expect, it } from 'vitest'
import { applyMoves, parseMoves } from '../../../../src/core/moves'
import { randomScramble } from '../../../../src/core/scramble'
import { isCrossDone, isPetal, planCross, planDaisy } from '../../../../src/core/solvers/lbl/daisy'
import type { LessonStep } from '../../../../src/core/solvers/lbl/daisy'
import { turnOver } from '../../../../src/core/turnOver'
import type { Face, FaceletString } from '../../../../src/core/types'
import { SOLVED } from '../../../../src/core/types'

const COLORS: Face[] = ['F', 'R', 'B', 'L']
const play = (state: FaceletString, steps: LessonStep[]) =>
  applyMoves(
    state,
    steps.flatMap((s) => s.turns.map((t) => t.move)),
  )
const mixed = () => turnOver(applyMoves(SOLVED, randomScramble()))

describe('turnOver', () => {
  it('puts yellow on top, keeps green in front, and undoes itself', () => {
    const over = turnOver(SOLVED)
    expect([over[4], over[13], over[22], over[31]]).toEqual(['D', 'L', 'F', 'U'])
    const state = applyMoves(SOLVED, randomScramble())
    expect(turnOver(turnOver(state))).toBe(state)
  })

  it('is the same cube: a turn of the top matches one of the bottom before', () => {
    const state = applyMoves(SOLVED, randomScramble())
    const pairs = ['U D', "D' U'", 'R L', 'L2 R2', 'F F', "B' B'"]
    for (const pair of pairs) {
      const [before, after] = parseMoves(pair)
      expect(turnOver(applyMoves(state, [before]))).toBe(applyMoves(turnOver(state), [after]))
    }
  })
})

describe('daisy and white cross', () => {
  it('makes the cross on 1,000 mixed cubes, one white edge at a time', () => {
    let longest = 0
    for (let i = 0; i < 1000; i++) {
      const start = mixed()
      const daisy = planDaisy(start)
      let state = start
      for (const step of daisy) {
        const petals = COLORS.filter((c) => isPetal(state, c)).length
        state = play(state, [step])
        expect(isPetal(state, step.color)).toBe(true)
        expect(COLORS.filter((c) => isPetal(state, c)).length).toBe(petals + 1)
      }
      // Always the daisy in the goal picture, unless there was nothing to do.
      if (daisy.length > 0) expect(COLORS.every((c) => isPetal(state, c))).toBe(true)
      const cross = planCross(state)
      state = play(state, cross)
      expect(isCrossDone(state)).toBe(true)
      // The cross really is on the white side of the cube as it was scanned.
      const scanned = turnOver(state)
      for (const at of [1, 3, 5, 7]) expect(scanned[at]).toBe('U')
      for (const face of [1, 2, 4, 5]) expect(scanned[face * 9 + 1]).toBe(scanned[face * 9 + 4])
      longest = Math.max(longest, [...daisy, ...cross].flatMap((s) => s.turns).length)
    }
    expect(longest).toBeLessThan(32)
  }, 60000)

  it('has nothing to do when the cross is already there', () => {
    expect(planDaisy(turnOver(SOLVED))).toEqual([])
    expect(planCross(turnOver(SOLVED))).toEqual([])
  })

  it('carries on from a half-finished cross after a new scan', () => {
    for (let i = 0; i < 100; i++) {
      const start = mixed()
      const daisy = play(start, planDaisy(start))
      const half = play(daisy, planCross(daisy).slice(0, 2))
      expect(planDaisy(half)).toEqual([])
      expect(isCrossDone(play(half, planCross(half)))).toBe(true)
    }
  })
})
