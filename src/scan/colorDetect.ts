import type { Face } from '../core/types'
import { FACE_ORDER } from '../core/facelets'

/**
 * PR-13: color sampling + classification. Pure — takes `ImageData` in,
 * returns plain data out; no video/canvas/DOM manipulation (that belongs to
 * whatever crops a video frame into the `ImageData` this module consumes, a
 * later PR). Used by the guided scan flow (PR-14/15) and by `calibrate.ts`.
 */

export interface RGB {
  r: number
  g: number
  b: number
}

export interface HSV {
  h: number
  s: number
  v: number
}

export interface StickerSample {
  rgb: RGB
  hsv: HSV
  /** Average per-channel variance of the sampled patch (0..~65025). High
   *  values mean the patch wasn't uniform — most often a specular glare
   *  highlight bleeding into part of it. */
  variance: number
}

export interface ColorMatch {
  color: Face
  confidence: number
}

export type ClassifiedSticker = StickerSample & ColorMatch

export function rgbToHsv({ r, g, b }: RGB): HSV {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const delta = max - min

  let h = 0
  if (delta !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6)
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2)
    else h = 60 * ((rn - gn) / delta + 4)
  }
  if (h < 0) h += 360

  const s = max === 0 ? 0 : delta / max
  const v = max
  return { h, s, v }
}

/** Circular hue distance in degrees (0..180) — hue 358 and hue 2 are 4
 *  degrees apart, not 356. */
export function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360
  return diff > 180 ? 360 - diff : diff
}

/** Fixed default centroids, used before per-cube calibration exists. These
 *  are how stickers look *through a camera*, which is duller and darker than
 *  the pure render colors in `render/colors.ts`: a real green sticker reads
 *  about half as saturated. See realPhotoColors.test.ts for the photos. */
export const DEFAULT_CENTROIDS: Readonly<Record<Face, HSV>> = {
  U: { h: 35, s: 0.16, v: 0.65 },
  R: { h: 355, s: 0.75, v: 0.6 },
  F: { h: 115, s: 0.5, v: 0.4 },
  D: { h: 48, s: 0.8, v: 0.7 },
  L: { h: 18, s: 0.72, v: 0.7 },
  B: { h: 217, s: 0.8, v: 0.4 },
}

/** How alike two readings are, across hue, saturation and value. For
 *  spotting the same sticker seen twice (duplicateGuard) — classification
 *  uses `rankCentroids` instead. */
export function colorDistance(a: HSV, b: HSV): number {
  return hueDistance(a.h, b.h) / 180 + 2 * Math.abs(a.s - b.s) + 0.4 * Math.abs(a.v - b.v)
}

/** Saturation below which a sticker counts as white: halfway between the
 *  white centroid and the dullest colored one, kept within sane limits so
 *  one bad center can't turn every sticker white (or none). */
function whiteCutoff(centroids: Readonly<Record<Face, HSV>>): number {
  const dullest = Math.min(...FACE_ORDER.filter((f) => f !== 'U').map((f) => centroids[f].s))
  return Math.max(0.25, Math.min(0.45, (centroids.U.s + dullest) / 2))
}

/**
 * Every centroid ranked by distance to `hsv`, nearest first. Two separate
 * questions, in order: is it white (saturation only — white has no
 * meaningful hue), and if not, which hue is nearest. Mixing them into one
 * weighted sum put dull greens as close to white as to green. Brightness is
 * ignored: it says more about the room than the sticker.
 */
function rankCentroids(
  hsv: HSV,
  centroids: Readonly<Record<Face, HSV>>,
): (readonly [Face, number])[] {
  const isWhite = hsv.s < whiteCutoff(centroids)
  return FACE_ORDER.map((color) => {
    if (color === 'U') return [color, isWhite ? 0 : 2] as const
    return [color, hueDistance(hsv.h, centroids[color].h) / 180 + (isWhite ? 1 : 0)] as const
  }).sort((a, b) => a[1] - b[1])
}

/** Distance from `hsv` to every color — see `rankCentroids`. */
export function colorCosts(
  hsv: HSV,
  centroids: Readonly<Record<Face, HSV>>,
): Record<Face, number> {
  return Object.fromEntries(rankCentroids(hsv, centroids)) as Record<Face, number>
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x))
}

/** Saturation this far from the white cutoff counts as clear-cut. */
const CLEAR_SATURATION_GAP = 0.12
// Even a perfect-looking match against the *fixed* defaults is provisional
// until calibration confirms it against this cube's own stickers — capped
// well under 1 so low-confidence review (PR-15) still catches these.
const UNCALIBRATED_CONFIDENCE_CAP = 0.7

/**
 * Nearest-centroid classification (see `rankCentroids`). Confidence says how
 * clear-cut the answer was, not how close the winner is: near the white
 * cutoff, or with two hues almost tied (red/orange, the hardest pair on a
 * camera), it drops below `LOW_CONFIDENCE_THRESHOLD` so the sticker is
 * marked for a tap-to-fix instead of silently guessed.
 *
 * `calibrated` must be `false` while classifying against `DEFAULT_CENTROIDS`
 * (before all six centers are captured) and `true` once classifying against
 * centroids from `calibrateFromCenters` — see calibrate.ts.
 */
export function classifyColor(
  hsv: HSV,
  centroids: Readonly<Record<Face, HSV>>,
  calibrated: boolean,
): ColorMatch {
  const ranked = rankCentroids(hsv, centroids)
  const [color, best] = ranked[0]
  const [, secondBest] = ranked[1]

  let confidence = clamp01(Math.abs(hsv.s - whiteCutoff(centroids)) / CLEAR_SATURATION_GAP)
  if (color !== 'U') {
    // Relative, not absolute: red and orange sit so close together that a
    // fixed margin would mark every one of them as unsure.
    const strictness = calibrated ? 2 : 1.2 // default hues are only a rough guide
    confidence = Math.min(confidence, clamp01((strictness * (secondBest - best)) / (secondBest + best)))
  }
  if (!calibrated) confidence = Math.min(confidence, UNCALIBRATED_CONFIDENCE_CAP)

  return { color, confidence }
}

export interface ClassificationDebugInfo {
  hsv: HSV
  bestFace: Face
  bestDistance: number
  runnerUpFace: Face
  runnerUpDistance: number
  /** Raw distance gap to the runner-up. For the `/dev` overlay only — the classifier itself
   *  never reads this. */
  margin: number
}

/** Dev-only diagnostic: the full nearest/runner-up breakdown behind
 *  `classifyColor`'s confidence score, for the scan screen's `/dev`
 *  overlay — lets a real red/orange (or any near-boundary) misread be
 *  inspected instead of guessed at. */
export function classifyColorDebug(
  hsv: HSV,
  centroids: Readonly<Record<Face, HSV>>,
): ClassificationDebugInfo {
  const [[bestFace, bestDistance], [runnerUpFace, runnerUpDistance]] = rankCentroids(hsv, centroids)
  return {
    hsv,
    bestFace,
    bestDistance,
    runnerUpFace,
    runnerUpDistance,
    margin: runnerUpDistance - bestDistance,
  }
}

// Beyond this average per-channel variance, a patch is treated as fully
// glare-affected for confidence purposes.
const VARIANCE_CAP = 1500
// A fully glare-affected patch can cost at most this much confidence — the
// median RGB (see samplePatch) already rejects most of the damage.
const GLARE_PENALTY_WEIGHT = 0.7

/** Below this confidence, a sticker is treated as "unsure" — the live scan
 *  overlay (PR-14) and the review screen's highlighting (PR-15) both use
 *  this same cutoff so the two stay visually consistent. */
export const LOW_CONFIDENCE_THRESHOLD = 0.5

/** `classifyColor` plus the glare penalty from a sample's patch variance
 *  (PR-13's third hard case: median rejects glare pixels from the color
 *  itself, but a high-variance patch still deserves less trust). */
export function classifySticker(
  sample: StickerSample,
  centroids: Readonly<Record<Face, HSV>>,
  calibrated: boolean,
): ClassifiedSticker {
  const match = classifyColor(sample.hsv, centroids, calibrated)
  const glarePenalty = clamp01(sample.variance / VARIANCE_CAP) * GLARE_PENALTY_WEIGHT
  const confidence = clamp01(match.confidence * (1 - glarePenalty))
  return { ...sample, color: match.color, confidence }
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

function variance(values: readonly number[]): number {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length
  return values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length
}

function readPixel(image: ImageData, x: number, y: number): RGB {
  const clampedX = Math.min(image.width - 1, Math.max(0, x))
  const clampedY = Math.min(image.height - 1, Math.max(0, y))
  const offset = (clampedY * image.width + clampedX) * 4
  return { r: image.data[offset], g: image.data[offset + 1], b: image.data[offset + 2] }
}

/** Median RGB (glare-resistant — not mean) over a small patch centered at
 *  (centerX, centerY), plus the patch's average per-channel variance. */
export function samplePatch(
  image: ImageData,
  centerX: number,
  centerY: number,
  patchWidth: number,
  patchHeight: number,
): StickerSample {
  const startX = Math.round(centerX - patchWidth / 2)
  const startY = Math.round(centerY - patchHeight / 2)
  const endX = startX + Math.max(1, Math.round(patchWidth))
  const endY = startY + Math.max(1, Math.round(patchHeight))

  const reds: number[] = []
  const greens: number[] = []
  const blues: number[] = []
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const pixel = readPixel(image, x, y)
      reds.push(pixel.r)
      greens.push(pixel.g)
      blues.push(pixel.b)
    }
  }

  const rgb: RGB = { r: median(reds), g: median(greens), b: median(blues) }
  const patchVariance = (variance(reds) + variance(greens) + variance(blues)) / 3
  return { rgb, hsv: rgbToHsv(rgb), variance: patchVariance }
}

// A reflection can turn one part of an orange sticker red, so read a good
// part of the sticker and let the median settle it. Still leaves a margin:
// a sticker fills about three quarters of its cell.
const PATCH_FRACTION = 0.4

/** How far the cube may sit from the middle of the boxes and still be
 *  followed, as a fraction of a cell. Kept under half the gap between two
 *  sample areas so a box can never latch onto its neighbor's sticker. */
const MAX_SHIFT = 0.24
const SHIFT_STEP = 0.06
/** A cube held a little further away than the boxes suggest. */
const GRID_SCALES = [1, 0.94, 0.88]
/** Beyond this a patch is simply "not on one sticker"; how much so (a bright
 *  window, a logo) must not outvote the other eight. */
const UNEVEN_CAP = 1500
/** Cost of moving the grid, so it stays put unless moving clearly helps. */
const SHIFT_COST = 1200

/** Average per-channel variance of any rectangle in constant time, via
 *  summed-area tables. Keeps the grid search cheap enough for live video. */
function varianceLookup(image: ImageData) {
  const { width, height, data } = image
  const stride = width + 1
  const sums = Array.from({ length: 6 }, () => new Float64Array(stride * (height + 1)))
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y + 1) * stride + x + 1
      for (let c = 0; c < 3; c++) {
        const value = data[(y * width + x) * 4 + c]
        const add = (table: Float64Array, v: number) => {
          table[at] = v + table[at - 1] + table[at - stride] - table[at - stride - 1]
        }
        add(sums[c], value)
        add(sums[c + 3], value * value)
      }
    }
  }
  return (centerX: number, centerY: number, size: number): number => {
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)))
    const x0 = clamp(centerX - size / 2, width - 1)
    const y0 = clamp(centerY - size / 2, height - 1)
    const x1 = Math.max(x0 + 1, clamp(centerX + size / 2, width))
    const y1 = Math.max(y0 + 1, clamp(centerY + size / 2, height))
    const area = (x1 - x0) * (y1 - y0)
    const mean = (t: Float64Array) =>
      (t[y1 * stride + x1] - t[y0 * stride + x1] - t[y1 * stride + x0] + t[y0 * stride + x0]) / area
    let total = 0
    for (let c = 0; c < 3; c++) total += mean(sums[c + 3]) - mean(sums[c]) ** 2
    return total / 3
  }
}

export interface GridFit {
  /** Offset of the cube from the middle of the boxes, in cells. */
  dx: number
  dy: number
  scale: number
}

/**
 * Finds where the cube really sits inside the boxes. Nobody holds it dead
 * center, and a sample that straddles a sticker's edge reads the plastic
 * around it. A sample lying fully on one sticker is even, so this picks the
 * small shift that makes all nine samples most even *together*: one sticker
 * with a reflection or a logo can't drag the grid away on its own.
 */
export function fitGrid(image: ImageData): GridFit {
  const cell = image.width / 3
  const varianceAt = varianceLookup(image)
  let best: GridFit = { dx: 0, dy: 0, scale: 1 }
  let bestCost = Infinity
  const steps = Math.round(MAX_SHIFT / SHIFT_STEP)
  for (const scale of GRID_SCALES) {
    for (let iy = -steps; iy <= steps; iy++) {
      for (let ix = -steps; ix <= steps; ix++) {
        const dx = ix * SHIFT_STEP
        const dy = iy * SHIFT_STEP
        let cost = SHIFT_COST * (dx * dx + dy * dy + (1 - scale) ** 2)
        for (let i = 0; i < 9; i++) {
          const x = (1.5 + dx + ((i % 3) - 1) * scale) * cell
          const y = (1.5 + dy + (Math.floor(i / 3) - 1) * scale) * cell
          cost += Math.min(UNEVEN_CAP, varianceAt(x, y, cell * PATCH_FRACTION))
        }
        if (cost < bestCost) {
          bestCost = cost
          best = { dx, dy, scale }
        }
      }
    }
  }
  return best
}

/**
 * Samples all 9 stickers of an already-cropped square guide image (PR-14
 * crops the video frame to the guide bounds before calling this) — one
 * median patch per sticker, row-major (top-left to bottom-right) to match
 * `FaceScan.colors`' order. Follows a cube held slightly off-center
 * (`fitGrid`).
 */
export function sampleGrid(image: ImageData): StickerSample[] {
  const cell = image.width / 3
  const { dx, dy, scale } = fitGrid(image)
  return Array.from({ length: 9 }, (_, i) =>
    samplePatch(
      image,
      (1.5 + dx + ((i % 3) - 1) * scale) * cell,
      (1.5 + dy + (Math.floor(i / 3) - 1) * scale) * cell,
      cell * PATCH_FRACTION,
      cell * PATCH_FRACTION,
    ),
  )
}
