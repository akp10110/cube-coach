import { describe, expect, it } from 'vitest'
import { EDGE_FACELETS } from '../../src/core/cubies'
import { FACE_ORDER, FACE_POSITIONS } from '../../src/core/facelets'
import { CAPTURE_ORDER, TOP_REFERENCE, faceProgress, topColorChanged } from '../../src/ui/scanInstructions'

describe('CAPTURE_ORDER', () => {
  it('is the fixed U, R, F, D, L, B sequence', () => {
    expect(CAPTURE_ORDER).toEqual(['U', 'R', 'F', 'D', 'L', 'B'])
  })
})

describe('faceProgress', () => {
  it('stays on the captured face until the user moves on', () => {
    // Capturing the fourth face used to jump straight to "Face 5 of 6".
    expect(faceProgress('D', false)).toBe('Face 4 of 6')
    expect(faceProgress('D', true)).toBe('Face 4 of 6 · captured')
    expect(faceProgress('L', false)).toBe('Face 5 of 6')
  })
})

describe('topColorChanged', () => {
  it('flags every side whose top color differs from the side before', () => {
    const changed = CAPTURE_ORDER.filter((face) => topColorChanged(face, CAPTURE_ORDER))
    // blue up for white, white up for red and green, green up for yellow, white again
    expect(changed).toEqual(['R', 'D', 'L'])
  })

  it('says nothing for the first side or a single rescanned side', () => {
    expect(topColorChanged('U', CAPTURE_ORDER)).toBe(false)
    expect(topColorChanged('D', ['D'])).toBe(false)
  })
})

describe('TOP_REFERENCE', () => {
  it('puts on top the face that borders row 0 in the facelet layout', () => {
    // Derived from the engine's own edge table: scans are stored unrotated,
    // so the top-middle sticker's edge partner is the face held on top.
    for (const face of CAPTURE_ORDER) {
      const topMiddle = FACE_POSITIONS[face][1]
      const edge = Object.values(EDGE_FACELETS).find((pair) => pair.includes(topMiddle))!
      const partner = edge.find((position) => position !== topMiddle)!
      expect(TOP_REFERENCE[face]).toBe(FACE_ORDER[Math.floor(partner / 9)])
    }
  })
})
