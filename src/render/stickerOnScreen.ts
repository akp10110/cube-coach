import { Euler, PerspectiveCamera, Vector3 } from 'three'
import type { Face } from '../core/types'
import { FACELET_MAPPINGS } from './cubeletMap'
import { DEFAULT_PITCH, DEFAULT_YAW } from './orientation'

/** Cube and camera measurements, shared with CubeRenderer so that marks
 *  placed over the picture land on the stickers it draws. */
export const CUBELET_SIZE = 0.95
export const SPACING = 1.02
export const CAMERA_FOV = 35
export const CAMERA_DISTANCE = 9

const NORMAL = {
  px: [1, 0, 0],
  nx: [-1, 0, 0],
  py: [0, 1, 0],
  ny: [0, -1, 0],
  pz: [0, 0, 1],
  nz: [0, 0, -1],
} as const

/** Where the middle of a sticker shows in a square picture of the cube from
 *  the guide view, as fractions from the top left. */
export function stickerOnScreen(face: Face, index: number): { x: number; y: number } {
  const mapping = FACELET_MAPPINGS.find((m) => m.face === face && m.index === index)
  if (!mapping) throw new Error(`No sticker ${face}${index}`)
  const camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.1, 100)
  camera.position.set(0, 0, CAMERA_DISTANCE)
  camera.updateMatrixWorld()
  const point = new Vector3(...mapping.coord)
    .multiplyScalar(SPACING)
    .addScaledVector(new Vector3(...NORMAL[mapping.localFace]), CUBELET_SIZE / 2)
    .applyEuler(new Euler(DEFAULT_PITCH, DEFAULT_YAW, 0))
    .project(camera)
  return { x: (point.x + 1) / 2, y: (1 - point.y) / 2 }
}
