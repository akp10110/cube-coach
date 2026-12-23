import type { Face } from '../core/types'
import { FACE_ORDER } from '../core/facelets'
import { validate } from '../core/validate'
import type { ColorMatch, HSV, StickerSample } from './colorDetect'
import { LOW_CONFIDENCE_THRESHOLD, classifySticker, colorCosts } from './colorDetect'

/**
 * Judges a finished scan's 54 stickers together instead of one at a time. A
 * cube has exactly nine of each color, so when red and orange look alike the
 * question becomes "which nine are the most orange", which survives lighting
 * that defeats any fixed boundary. Pure and still D7: nearest centroid,
 * anchored on the six centers.
 */

/** One scanned face: nine samples, plus any colors the user set by hand. */
export interface FaceReading {
  samples: readonly StickerSample[]
  overrides: Partial<Record<number, Face>>
}

export interface ResolvedCube {
  faces: Record<Face, ColorMatch[]>
  /** Each color's average over all its stickers: steadier than one center. */
  centroids: Record<Face, HSV>
}

interface Sticker {
  sample: StickerSample
  /** Known color: a center, or one the user set. Never reassigned. */
  fixed: Face | undefined
}

const PER_COLOR = 9
/** Rounds of assign-then-average; it settles in two or three. */
const MAX_ROUNDS = 6
/** Shown for a sticker the nine-of-each rule moved: below the "unsure" cutoff. */
const REASSIGNED_CONFIDENCE = 0.3

/** Average color; hue is averaged around the circle, so 358 and 2 give 0. */
function meanHsv(colors: readonly HSV[]): HSV {
  const rad = Math.PI / 180
  const x = colors.reduce((sum, c) => sum + Math.cos(c.h * rad), 0)
  const y = colors.reduce((sum, c) => sum + Math.sin(c.h * rad), 0)
  return {
    h: (Math.atan2(y, x) / rad + 360) % 360,
    s: colors.reduce((sum, c) => sum + c.s, 0) / colors.length,
    v: colors.reduce((sum, c) => sum + c.v, 0) / colors.length,
  }
}

/**
 * Cheapest assignment with nine stickers per color. Starts from everyone's
 * nearest color, then repeatedly moves one sticker's worth of surplus from
 * an over-full color to a short one along the cheapest chain of swaps
 * (min-cost flow on six nodes, so the result is optimal, not greedy).
 */
function assignNineEach(
  stickers: readonly Sticker[],
  costs: readonly Record<Face, number>[],
): Face[] {
  const assigned = stickers.map(
    ({ fixed }, i) =>
      fixed ?? FACE_ORDER.reduce((best, c) => (costs[i][c] < costs[i][best] ? c : best)),
  )
  const countOf = (color: Face) => assigned.filter((c) => c === color).length

  for (;;) {
    // Cheapest known way to push one sticker out of a surplus and into `color`.
    const reach = new Map<Face, { cost: number; from?: Face; sticker?: number }>()
    for (const c of FACE_ORDER) if (countOf(c) > PER_COLOR) reach.set(c, { cost: 0 })
    if (reach.size === 0) return assigned

    for (let round = 0; round < FACE_ORDER.length; round++) {
      stickers.forEach(({ fixed }, i) => {
        const from = assigned[i]
        const start = reach.get(from)
        if (fixed || !start) return
        for (const to of FACE_ORDER) {
          if (to === from) continue
          const cost = start.cost + costs[i][to] - costs[i][from]
          if (cost < (reach.get(to)?.cost ?? Infinity) - 1e-9) {
            reach.set(to, { cost, from, sticker: i })
          }
        }
      })
    }

    const short = FACE_ORDER.filter((c) => countOf(c) < PER_COLOR && reach.has(c))
    // Only possible when hand-set colors already break nine-of-each; leave
    // it for `validate()` to explain.
    if (short.length === 0) return assigned
    let to = short.reduce((a, b) => (reach.get(b)!.cost < reach.get(a)!.cost ? b : a))
    for (let step = reach.get(to)!; step.from !== undefined; step = reach.get(to)!) {
      assigned[step.sticker!] = to
      to = step.from
    }
  }
}

/**
 * One misread breaks nine-of-each, so the rule moves a second, innocent
 * sticker to make up the numbers: two wrong stickers with each other's
 * colors. If the cube is impossible and exactly one swap of two stickers
 * makes it possible, that swap is the answer. With several candidates it
 * would be a guess, so nothing changes and the user is asked instead. At
 * least one of the two must already be in doubt.
 */
function findOnlySwap(colors: readonly ColorMatch[], locked: readonly boolean[]): [number, number] | null {
  const letters = colors.map((c) => c.color)
  if (validate(letters.join('')).ok) return null
  let found: [number, number] | null = null
  for (let i = 0; i < letters.length; i++) {
    for (let j = i + 1; j < letters.length; j++) {
      if (locked[i] || locked[j] || letters[i] === letters[j]) continue
      const swapped = [...letters]
      swapped[i] = letters[j]
      swapped[j] = letters[i]
      if (!validate(swapped.join('')).ok) continue
      if (found) return null
      found = [i, j]
    }
  }
  if (!found) return null
  const inDoubt = found.some((i) => colors[i].confidence < LOW_CONFIDENCE_THRESHOLD)
  return inDoubt ? found : null
}

export function resolveCube(readings: Readonly<Record<Face, FaceReading>>): ResolvedCube {
  const stickers: Sticker[] = FACE_ORDER.flatMap((face) =>
    readings[face].samples.map((sample, i) => ({
      sample,
      fixed: i === 4 ? face : readings[face].overrides[i],
    })),
  )

  let centroids = Object.fromEntries(
    FACE_ORDER.map((face) => [face, readings[face].samples[4].hsv]),
  ) as Record<Face, HSV>
  let assigned: Face[] = []
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const next = assignNineEach(
      stickers,
      stickers.map(({ sample }) => colorCosts(sample.hsv, centroids)),
    )
    if (next.every((color, i) => color === assigned[i])) break
    assigned = next
    centroids = Object.fromEntries(
      FACE_ORDER.map((face) => [
        face,
        meanHsv(stickers.filter((_, i) => assigned[i] === face).map(({ sample }) => sample.hsv)),
      ]),
    ) as Record<Face, HSV>
  }

  const matches = stickers.map(({ sample, fixed }, i): ColorMatch => {
    if (fixed) return { color: fixed, confidence: 1 }
    const alone = classifySticker(sample, centroids, true)
    return alone.color === assigned[i]
      ? { color: alone.color, confidence: alone.confidence }
      : { color: assigned[i], confidence: Math.min(alone.confidence, REASSIGNED_CONFIDENCE) }
  })

  const swap = findOnlySwap(
    matches,
    stickers.map(({ fixed }) => fixed !== undefined),
  )
  if (swap) {
    const [i, j] = swap
    const color = matches[i].color
    // Unsure on purpose: the user should see and confirm what was changed.
    matches[i] = { color: matches[j].color, confidence: REASSIGNED_CONFIDENCE }
    matches[j] = { color, confidence: REASSIGNED_CONFIDENCE }
  }

  return {
    faces: Object.fromEntries(
      FACE_ORDER.map((face, f) => [face, matches.slice(f * PER_COLOR, (f + 1) * PER_COLOR)]),
    ) as Record<Face, ColorMatch[]>,
    centroids,
  }
}
