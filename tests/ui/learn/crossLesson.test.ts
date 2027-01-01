import { describe, expect, it } from 'vitest'
import { applyMove, applyMoves } from '../../../src/core/moves'
import { randomScramble } from '../../../src/core/scramble'
import { SOLVED } from '../../../src/core/types'
import { turnOver } from '../../../src/core/turnOver'
import { CROSS_GOAL, DAISY_GOAL, buildCrossLesson } from '../../../src/ui/learn/crossLesson'

describe('white cross lesson', () => {
  it('shows the cube as it really is before every turn, from scan to cross', () => {
    for (let i = 0; i < 50; i++) {
      const cube = applyMoves(SOLVED, randomScramble())
      const { daisy, daisyDone, cross, crossDone } = buildCrossLesson(cube)
      let state = turnOver(cube)
      for (const frame of [...daisy, ...cross]) {
        expect(frame.state).toBe(state)
        expect(frame.moves[frame.at]).toBe(frame.move)
        // A ring always lands on one of the three sides that show.
        for (const { face } of frame.marks) expect(['U', 'F', 'R']).toContain(face)
        state = applyMove(state, frame.move)
        if (frame === daisy.at(-1)) expect(state).toBe(daisyDone)
      }
      expect(state).toBe(crossDone)
    }
  })

  it('has goal pictures with only what matters in color', () => {
    expect(DAISY_GOAL.slice(0, 9)).toBe('.U.UDU.U.')
    expect(CROSS_GOAL.slice(0, 27)).toBe('.U.UUU.U..R..R.....F..F....')
  })
})
