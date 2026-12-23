import { describe, expect, it } from 'vitest'
import type { Face } from '../../src/core/types'
import { SOLVED } from '../../src/core/types'
import { FACE_ORDER, faceOf } from '../../src/core/facelets'
import { applyMoves } from '../../src/core/moves'
import type { HSV } from '../../src/scan/colorDetect'
import { LOW_CONFIDENCE_THRESHOLD, classifyColor } from '../../src/scan/colorDetect'
import { calibrateFromCenters } from '../../src/scan/calibrate'
import type { FaceReading } from '../../src/scan/resolveCube'
import { resolveCube } from '../../src/scan/resolveCube'

const STATE = applyMoves(SOLVED, ['R', 'U2', "F'", 'L', 'D', 'B2', "R'", 'U', 'F', "D'", 'L2', 'B'])

/** Mid-range hues from the real webcam photos; yellow is assumed. */
const WEBCAM: Record<Face, HSV> = {
  U: { h: 34, s: 0.16, v: 0.65 },
  R: { h: 0, s: 0.78, v: 0.57 },
  F: { h: 107, s: 0.55, v: 0.38 },
  D: { h: 47, s: 0.78, v: 0.64 },
  L: { h: 11, s: 0.72, v: 0.65 },
  B: { h: 218, s: 0.85, v: 0.29 },
}

/** Small deterministic generator, so a failure is repeatable. */
function random(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function scan(shade: (color: Face) => HSV): Record<Face, FaceReading> {
  return Object.fromEntries(
    FACE_ORDER.map((face) => [
      face,
      {
        samples: faceOf(STATE, face).map((c) => ({ hsv: shade(c), rgb: { r: 0, g: 0, b: 0 }, variance: 0 })),
        overrides: {},
      },
    ]),
  ) as Record<Face, FaceReading>
}

/** Every sticker's hue wobbles by up to `spread` degrees either way. */
function wobblyScan(seed: number, spread: number) {
  const next = random(seed)
  return scan((c) => ({ ...WEBCAM[c], h: (WEBCAM[c].h + (next() * 2 - 1) * spread + 360) % 360 }))
}

const read = (cube: ReturnType<typeof resolveCube>) =>
  FACE_ORDER.map((f) => cube.faces[f].map((s) => s.color).join('')).join('')

/** The previous behavior: nearest center, each sticker on its own. */
function readOneAtATime(readings: Record<Face, FaceReading>): string {
  const centers = calibrateFromCenters(
    Object.fromEntries(FACE_ORDER.map((f) => [f, readings[f].samples[4].hsv])) as Record<Face, HSV>,
  )
  return FACE_ORDER.map((f) =>
    readings[f].samples.map((s, i) => (i === 4 ? f : classifyColor(s.hsv, centers, true).color)).join(''),
  ).join('')
}

const countWrong = (colors: string) => [...colors].filter((c, i) => c !== STATE[i]).length

describe('resolveCube', () => {
  it('reads a clean scan exactly, with nothing marked unsure', () => {
    const cube = resolveCube(scan((c) => WEBCAM[c]))
    expect(read(cube)).toBe(STATE)
    const all = FACE_ORDER.flatMap((f) => cube.faces[f])
    expect(all.every((s) => s.confidence >= LOW_CONFIDENCE_THRESHOLD)).toBe(true)
  })

  it('recovers reds and oranges that one-at-a-time matching gets wrong', () => {
    // An orange center reddened by a reflection drags the boundary into red.
    const readings = scan((c) => WEBCAM[c])
    readings.L.samples = readings.L.samples.map((s, i) => (i === 4 ? { ...s, hsv: { ...s.hsv, h: 3 } } : s))
    readings.R.samples = readings.R.samples.map((s, i) => (i === 4 ? { ...s, hsv: { ...s.hsv, h: 355 } } : s))

    expect(countWrong(readOneAtATime(readings))).toBeGreaterThan(0)
    expect(read(resolveCube(readings))).toBe(STATE)
  })

  // Red and orange are 11 degrees apart in WEBCAM. At a 5 degree wobble they
  // never overlap; at 7 they do, so no method could separate them all.
  it.each([
    { spread: 5, overlap: false },
    { spread: 7, overlap: true },
  ])('beats one-at-a-time matching over 200 uneven scans (wobble $spread)', ({ spread, overlap }) => {
    let together = 0
    let alone = 0
    for (let seed = 1; seed <= 200; seed++) {
      const readings = wobblyScan(seed, spread)
      const colors = read(resolveCube(readings))
      expect(FACE_ORDER.every((f) => colors.split(f).length - 1 === 9)).toBe(true)
      together += countWrong(colors)
      alone += countWrong(readOneAtATime(readings))
    }
    expect(alone).toBeGreaterThan(0)
    if (overlap) expect(together).toBeLessThan(alone * 0.7)
    else expect(together).toBe(0)
  })

  it('marks a sticker as unsure when the nine-of-each rule moved it', () => {
    const readings = scan((c) => WEBCAM[c])
    const [face, index] = FACE_ORDER.flatMap((f) =>
      faceOf(STATE, f).map((c, i) => [f, i, c] as const),
    ).find(([, i, c]) => c === 'L' && i !== 4)!
    // One orange so red that it looks like a red.
    readings[face].samples = readings[face].samples.map((s, i) =>
      i === index ? { ...s, hsv: { ...s.hsv, h: 2 } } : s,
    )
    const cube = resolveCube(readings)
    expect(read(cube)).toBe(STATE)
    expect(cube.faces[face][index].confidence).toBeLessThan(LOW_CONFIDENCE_THRESHOLD)
  })

  it('never changes a color the user set, even if that breaks nine of each', () => {
    const readings = scan((c) => WEBCAM[c])
    const whites = FACE_ORDER.flatMap((f) => faceOf(STATE, f).map((c, i) => [f, i, c] as const)).filter(
      ([, i, c]) => c === 'U' && i !== 4,
    )
    const reds = FACE_ORDER.flatMap((f) => faceOf(STATE, f).map((c, i) => [f, i, c] as const)).filter(
      ([, i, c]) => c === 'R' && i !== 4,
    )
    // All eight whites confirmed, plus one red wrongly set to white: ten whites.
    for (const [f, i] of [...whites, reds[0]]) readings[f].overrides = { ...readings[f].overrides, [i]: 'U' }
    const cube = resolveCube(readings)
    expect(cube.faces[reds[0][0]][reds[0][1]]).toEqual({ color: 'U', confidence: 1 })
  })

  describe('mix-ups fixed by the possible-cube rule', () => {
    /** The cube from a real scan that ended with two stickers swapped. */
    const REAL = 'FFURURUBR' + 'UULURBRRU' + 'LLBFFBRUF' + 'BLDDDDBFF' + 'DBBDLLDFD' + 'FRLDBLRUL'
    const realScan = (misread: Record<number, HSV>) =>
      Object.fromEntries(
        FACE_ORDER.map((face, f) => [
          face,
          {
            samples: faceOf(REAL, face).map((c, i) => ({
              hsv: misread[f * 9 + i] ?? WEBCAM[c],
              rgb: { r: 0, g: 0, b: 0 },
              variance: 0,
            })),
            overrides: {},
          },
        ]),
      ) as Record<Face, FaceReading>
    const D7 = 27 + 6
    const B8 = 45 + 7

    it('undoes the real mix-up: a blue read as plastic that turned a white blue', () => {
      // D7 came out white; B8, slightly tinted, was then pushed to blue.
      const cube = resolveCube(realScan({ [D7]: { h: 40, s: 0.14, v: 0.7 }, [B8]: { h: 215, s: 0.3, v: 0.6 } }))
      expect(read(cube)).toBe(REAL)
      expect(cube.faces.D[6].confidence).toBeLessThan(LOW_CONFIDENCE_THRESHOLD)
      expect(cube.faces.B[7].confidence).toBeLessThan(LOW_CONFIDENCE_THRESHOLD)
    })

    it('leaves a color the user set alone, even if swapping it would help', () => {
      const readings = realScan({ [B8]: { h: 215, s: 0.3, v: 0.6 } })
      readings.D.overrides = { 6: 'U' }
      expect(resolveCube(readings).faces.D[6]).toEqual({ color: 'U', confidence: 1 })
    })
  })
})
