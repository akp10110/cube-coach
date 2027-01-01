import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { angleForMove, arrowPath, demoFrame } from '../../src/render/cue'
import type { Move } from '../../src/core/types'

const AXIS_VECTOR = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) }

describe('angleForMove', () => {
  it('quarter turns sweep 90 deg, doubles sweep 180 deg', () => {
    expect(Math.abs(angleForMove('U').angle)).toBeCloseTo(Math.PI / 2)
    expect(Math.abs(angleForMove('U2').angle)).toBeCloseTo(Math.PI)
  })

  it('a move and its prime are equal and opposite', () => {
    expect(angleForMove("R'").angle).toBeCloseTo(-angleForMove('R').angle)
  })

  it('covers all 18 moves without throwing', () => {
    const faces = ['U', 'D', 'L', 'R', 'F', 'B'] as const
    const suffixes = ['', "'", '2'] as const
    for (const face of faces) {
      for (const suffix of suffixes) {
        const move = `${face}${suffix}` as Move
        expect(() => angleForMove(move)).not.toThrow()
      }
    }
  })
})

const MOVES = ['U', 'D', 'L', 'R', 'F', 'B'].flatMap((f) => [f, `${f}'`, `${f}2`]) as Move[]

describe('arrowPath', () => {
  it.each(MOVES)('%s: points the way the row really turns', (move) => {
    const { axis, angle } = angleForMove(move)
    const spin = AXIS_VECTOR[axis].clone().multiplyScalar(Math.sign(angle))
    const points = arrowPath(move).map((p) => new Vector3(p.x, p.y, p.z))
    for (let i = 1; i < points.length; i++) {
      const middle = points[i]
        .clone()
        .add(points[i - 1])
        .multiplyScalar(0.5)
      const step = points[i].clone().sub(points[i - 1])
      expect(step.dot(spin.clone().cross(middle))).toBeGreaterThan(0)
    }
  })

  it.each(MOVES)('%s: runs along the moving row, on sides that can be seen', (move) => {
    const { axis, layer } = angleForMove(move)
    for (const p of arrowPath(move)) {
      expect(Math.abs(p[axis] * layer - 1)).toBeLessThan(0.6)
      // On top, in front or on the right: what the guide view shows.
      expect(Math.max(p.x, p.y, p.z)).toBeGreaterThan(1.5)
    }
  })
})

describe('demoFrame', () => {
  it('turns once for a single move, and never counts', () => {
    expect(demoFrame('R', 0)).toEqual({ quarters: 0, count: 0 })
    expect(demoFrame("R'", 2200)).toEqual({ quarters: 1, count: 0 })
  })

  it('shows a double as two turns with a pause, counting 1 then 2', () => {
    expect(demoFrame('U2', 500)).toEqual({ quarters: 0, count: 0 })
    expect(demoFrame('U2', 2300)).toEqual({ quarters: 1, count: 1 })
    expect(demoFrame('U2', 4000)).toEqual({ quarters: 2, count: 2 })
  })

  it('repeats', () => {
    expect(demoFrame('U2', 5300 + 2300)).toEqual(demoFrame('U2', 2300))
  })
})
