import { describe, expect, it } from 'vitest'
import { DEFAULT_CENTROIDS, classifyColor, rgbToHsv } from '../../src/scan/colorDetect'
import { isLikelyRequestedSide } from '../../src/scan/duplicateGuard'

// The red-looking bottom edge of a real orange sticker (webcam screenshot);
// it classifies as red. The red is an assumed dim-light value.
const dimOrange = rgbToHsv({ r: 154, g: 39, b: 35 })
const dimRed = rgbToHsv({ r: 130, g: 25, b: 35 })

describe('isLikelyRequestedSide', () => {
  it('accepts a dim orange center that reads as red after red is captured', () => {
    expect(classifyColor(dimOrange, DEFAULT_CENTROIDS, false).color).toBe('R')
    expect(isLikelyRequestedSide(dimOrange, 'L', DEFAULT_CENTROIDS, [dimRed])).toBe(true)
  })

  it('still rejects the red side shown again when orange is requested', () => {
    expect(isLikelyRequestedSide(dimRed, 'L', DEFAULT_CENTROIDS, [dimRed])).toBe(false)
  })

  it('rejects a center that looks nothing like the requested color', () => {
    expect(isLikelyRequestedSide(dimOrange, 'B', DEFAULT_CENTROIDS, [])).toBe(false)
  })
})
