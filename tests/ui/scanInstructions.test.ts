import { describe, expect, it } from 'vitest'
import { EDGE_FACELETS } from '../../src/core/cubies'
import { FACE_ORDER, FACE_POSITIONS } from '../../src/core/facelets'
import { CAPTURE_ORDER, TOP_REFERENCE, faceProgress, holdInstruction } from '../../src/ui/scanInstructions'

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

describe('holdInstruction', () => {
  it('names the facing and top centers for U', () => {
    expect(holdInstruction('U')).toBe(
      'Hold the white center facing the camera, blue center on top.',
    )
  })

  it('gives a hold instruction for every face in the capture order', () => {
    expect(holdInstruction('R')).toBe(
      'Hold the red center facing the camera, white center on top.',
    )
    expect(holdInstruction('F')).toBe(
      'Hold the green center facing the camera, white center on top.',
    )
    expect(holdInstruction('D')).toBe(
      'Hold the yellow center facing the camera, green center on top.',
    )
    expect(holdInstruction('L')).toBe(
      'Hold the orange center facing the camera, white center on top.',
    )
    expect(holdInstruction('B')).toBe(
      'Hold the blue center facing the camera, white center on top.',
    )
  })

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

  it('never names the same color twice (a face can never be its own top reference)', () => {
    for (const face of CAPTURE_ORDER) {
      const instruction = holdInstruction(face)
      const [facingClause, topClause] = instruction.split(', ')
      const facingColor = facingClause.replace('Hold the ', '').replace(' center facing the camera', '')
      const topColor = topClause.replace(' center on top.', '')
      expect(topColor).not.toBe(facingColor)
    }
  })
})
