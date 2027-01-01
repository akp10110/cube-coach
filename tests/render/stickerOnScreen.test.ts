import { describe, expect, it } from 'vitest'
import { stickerOnScreen } from '../../src/render/stickerOnScreen'

describe('stickerOnScreen', () => {
  it('keeps every sticker of the three visible sides inside the picture', () => {
    for (const face of ['U', 'F', 'R'] as const) {
      for (let index = 0; index < 9; index++) {
        const { x, y } = stickerOnScreen(face, index)
        expect(Math.min(x, y)).toBeGreaterThan(0)
        expect(Math.max(x, y)).toBeLessThan(1)
      }
    }
  })

  it('puts the top above, the right side to the right, and rows in order', () => {
    const front = stickerOnScreen('F', 4)
    expect(stickerOnScreen('U', 4).y).toBeLessThan(front.y)
    expect(stickerOnScreen('R', 4).x).toBeGreaterThan(front.x)
    expect(stickerOnScreen('F', 3).x).toBeLessThan(front.x)
    expect(stickerOnScreen('F', 7).y).toBeGreaterThan(front.y)
  })
})
