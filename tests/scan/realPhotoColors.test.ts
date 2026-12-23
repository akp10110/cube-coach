import { describe, expect, it } from 'vitest'
import type { Face } from '../../src/core/types'
import { DEFAULT_CENTROIDS, LOW_CONFIDENCE_THRESHOLD, classifyColor, rgbToHsv } from '../../src/scan/colorDetect'

/**
 * Sticker colors measured from photos of one real white-bodied cube. The
 * greens and oranges here were misread as white and red on the live site.
 * No photo so far shows a yellow sticker.
 */
const PHOTOS: Record<string, [Face, number, number, number][]> = {
  'webcam scan 1': [
    ['F', 51, 86, 33], ['U', 152, 140, 123], ['U', 159, 146, 129],
    ['L', 159, 72, 47], ['U', 142, 136, 124], ['U', 153, 144, 129],
    ['B', 11, 30, 68], ['F', 44, 84, 43], ['F', 35, 81, 31],
  ],
  'webcam scan 2': [
    ['U', 194, 178, 159], ['F', 72, 111, 56], ['F', 64, 105, 50],
    ['L', 171, 63, 44], ['U', 176, 164, 152], ['R', 161, 58, 52],
    ['R', 127, 13, 19], ['B', 10, 36, 79], ['U', 143, 135, 125],
  ],
  'brighter photo': [
    ['L', 211, 100, 57], ['L', 217, 99, 57], ['B', 81, 89, 134],
    ['R', 216, 86, 82], ['R', 234, 113, 111], ['R', 237, 112, 113],
    ['U', 207, 188, 167], ['U', 226, 203, 186],
  ],
}

describe('real photo colors classify correctly before calibration', () => {
  for (const [photo, stickers] of Object.entries(PHOTOS)) {
    it(photo, () => {
      const read = stickers.map(([, r, g, b]) => classifyColor(rgbToHsv({ r, g, b }), DEFAULT_CENTROIDS, false).color)
      expect(read).toEqual(stickers.map(([face]) => face))
    })
  }

  it('marks a red/orange near-tie as unsure', () => {
    // The reflection-reddened bottom edge of a real orange sticker.
    const { confidence } = classifyColor(rgbToHsv({ r: 154, g: 39, b: 35 }), DEFAULT_CENTROIDS, false)
    expect(confidence).toBeLessThan(LOW_CONFIDENCE_THRESHOLD)
  })

  it('a dull green is not a near-tie with white', () => {
    const { confidence } = classifyColor(rgbToHsv({ r: 72, g: 111, b: 56 }), DEFAULT_CENTROIDS, false)
    expect(confidence).toBeGreaterThan(0.6)
  })
})
