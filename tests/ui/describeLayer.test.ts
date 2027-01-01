import { describe, expect, it } from 'vitest'
import { describeLayer, explainCode } from '../../src/ui/describeLayer'
import { arrowPath } from '../../src/render/cue'
import type { Move } from '../../src/core/types'

const MOVES = ['U', 'D', 'L', 'R', 'F', 'B'].flatMap((f) => [f, `${f}'`, `${f}2`]) as Move[]

describe('describeLayer', () => {
  it.each(MOVES)('%s: the words say the same as the arrow on the cube', (move) => {
    const path = arrowPath(move)
    const [start, end] = [path[0], path[path.length - 1]]
    const { arrow, headline } = describeLayer(move)
    if (move.startsWith('F')) {
      // Over the top of the front from left to right is clockwise.
      expect(arrow).toBe(end.x > start.x ? '↻' : '↺')
      return
    }
    const upDown = move.startsWith('R') || move.startsWith('L')
    const word = upDown ? (end.y > start.y ? 'up' : 'down') : end.x > start.x ? 'right' : 'left'
    expect(headline.endsWith(word)).toBe(true)
    expect(arrow).toBe({ up: '↑', down: '↓', left: '←', right: '→' }[word])
  })

  it.each(MOVES)('%s: marks only double turns as twice', (move) => {
    expect(describeLayer(move).twice).toBe(move.endsWith('2'))
  })

  it('never uses words that beginners tripped over', () => {
    for (const move of MOVES) {
      expect(describeLayer(move).headline).not.toMatch(/clockwise|quarter|half/i)
    }
  })
})

describe('explainCode', () => {
  it('explains the letter and the mark', () => {
    expect(explainCode('D')).toEqual({
      letter: 'D is for Down: the bottom row.',
      mark: 'No mark after it means one normal turn.',
    })
    expect(explainCode("R'").mark).toBe(
      "The little mark ' means turn it the opposite way to plain R.",
    )
    expect(explainCode('U2').mark).toBe('The 2 means turn it two times.')
  })
})
