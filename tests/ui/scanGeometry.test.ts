import { describe, expect, it } from 'vitest'
import type { Face } from '../../src/core/types'
import { DEFAULT_CENTROIDS, classifyColor, sampleGrid } from '../../src/scan/colorDetect'
import type { RGB } from '../../src/scan/colorDetect'
import { GUIDE_SIZE, TARGET_INSET, TARGET_INSET_FRACTION, overlayColumn } from '../../src/ui/scanGeometry'
import { computeCoverCrop, computeTargetCrop } from '../../src/ui/useFaceCapture'

const WALL: RGB = { r: 200, g: 200, b: 195 } // reads as white
const FACE: { face: Face; rgb: RGB }[] = [
  { face: 'F', rgb: { r: 0, g: 155, b: 72 } },
  { face: 'R', rgb: { r: 183, g: 18, b: 52 } },
  { face: 'B', rgb: { r: 0, g: 70, b: 173 } },
  { face: 'L', rgb: { r: 255, g: 88, b: 0 } },
  { face: 'D', rgb: { r: 255, g: 213, b: 0 } },
  { face: 'F', rgb: { r: 0, g: 155, b: 72 } },
  { face: 'B', rgb: { r: 0, g: 70, b: 173 } },
  { face: 'R', rgb: { r: 183, g: 18, b: 52 } },
  { face: 'L', rgb: { r: 255, g: 88, b: 0 } },
]

/** A GUIDE_SIZE-square "video frame": plain wall everywhere, with a cube
 *  face centred in the corner brackets at `fill` of their size. A real
 *  on-device screenshot showed the cube held at about 90% of the brackets,
 *  which is natural (nobody lines it up edge to edge). */
function frameWithFaceInBrackets(fill: number): ImageData {
  const size = GUIDE_SIZE
  const data = new Uint8ClampedArray(size * size * 4)
  const faceSide = (size - TARGET_INSET * 2) * fill
  const start = (size - faceSide) / 2
  const end = start + faceSide
  const cell = faceSide / 3
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inside = x >= start && x < end && y >= start && y < end
      const { r, g, b } = inside
        ? FACE[Math.floor((y - start) / cell) * 3 + Math.floor((x - start) / cell)].rgb
        : WALL
      const i = (y * size + x) * 4
      data.set([r, g, b, 255], i)
    }
  }
  return { data, width: size, height: size, colorSpace: 'srgb' } as ImageData
}

/** What `drawImage` does with a source rect, at 1:1 scale. */
function crop(image: ImageData, sx: number, sy: number, side: number): ImageData {
  const x0 = Math.round(sx)
  const y0 = Math.round(sy)
  const s = Math.round(side)
  const data = new Uint8ClampedArray(s * s * 4)
  for (let y = 0; y < s; y++) {
    const from = ((y0 + y) * image.width + x0) * 4
    data.set(image.data.subarray(from, from + s * 4), y * s * 4)
  }
  return { data, width: s, height: s, colorSpace: 'srgb' } as ImageData
}

function classify(image: ImageData): Face[] {
  return sampleGrid(image).map((s) => classifyColor(s.hsv, DEFAULT_CENTROIDS, false).color)
}

describe('computeTargetCrop', () => {
  it('is the cover crop when there is no inset', () => {
    expect(computeTargetCrop(1280, 720, 0)).toEqual(computeCoverCrop(1280, 720))
  })

  it('shrinks the cover square by the inset fraction on every side', () => {
    const { sx, sy, side } = computeTargetCrop(1280, 720, 0.25)
    expect({ sx, sy, side }).toEqual({ sx: 280 + 180, sy: 180, side: 360 })
  })

  it('maps the on-screen bracket inset onto the native frame', () => {
    const { sx, sy, side } = computeTargetCrop(GUIDE_SIZE, GUIDE_SIZE, TARGET_INSET_FRACTION)
    expect(sx).toBeCloseTo(TARGET_INSET)
    expect(sy).toBeCloseTo(TARGET_INSET)
    expect(side).toBeCloseTo(GUIDE_SIZE - TARGET_INSET * 2)
  })
})

describe('sampling lines up with the corner brackets (regression)', () => {
  it.each([1, 0.9, 0.8])('reads all nine stickers of a face filling %s of the brackets', (fill) => {
    const frame = frameWithFaceInBrackets(fill)
    const { sx, sy, side } = computeTargetCrop(frame.width, frame.height, TARGET_INSET_FRACTION)
    expect(classify(crop(frame, sx, sy, side))).toEqual(FACE.map((f) => f.face))
  })

  it('the old whole-frame sampling reads only the centre, the edges and corners hit the wall', () => {
    // Documents the bug: thirds of the whole viewfinder put the outer
    // samples outside the cube, on whatever is behind it.
    const frame = frameWithFaceInBrackets(0.9)
    const { sx, sy, side } = computeCoverCrop(frame.width, frame.height)
    const read = classify(crop(frame, sx, sy, side))
    expect(read[4]).toBe(FACE[4].face)
    for (const outer of [0, 1, 2, 3, 5, 6, 7, 8]) expect(read[outer]).toBe('U')
  })
})

describe('overlayColumn', () => {
  it('keeps columns as-is for an un-mirrored preview', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => overlayColumn(i, false))).toEqual([0, 1, 2, 0, 1, 2, 0, 1, 2])
  })

  it('flips left and right for a mirrored preview, so each dot sits over its sticker', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => overlayColumn(i, true))).toEqual([2, 1, 0, 2, 1, 0, 2, 1, 0])
  })
})
