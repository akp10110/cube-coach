import type { Face } from '../core/types'
import { FACE_COLOR_NAMES, STICKER_COLORS } from '../render/colors'
import { TARGET_INSET } from './scanGeometry'
import { TOP_REFERENCE } from './scanInstructions'

/** Sticker colors too light for white text. */
const LIGHT_COLORS: ReadonlySet<Face> = new Set<Face>(['U', 'D', 'L', 'F'])

function ColorName({ face }: { face: Face }) {
  return (
    <strong className="color-name">
      <i style={{ background: STICKER_COLORS[face] }} aria-hidden="true" />
      {FACE_COLOR_NAMES[face]}
    </strong>
  )
}

type Point = readonly [number, number]

/** The three visible sides of the little cube: a corner, then the steps to
 *  the next sticker along and the next row down. */
const GUIDE_SIDES: Record<'front' | 'top' | 'right', readonly [Point, Point, Point]> = {
  front: [
    [5, 37],
    [24, 0],
    [0, 23.5],
  ],
  top: [
    [33, 7],
    [24, 0],
    [-9.3, 9.6],
  ],
  right: [
    [78, 36],
    [9.1, -9.5],
    [0, 23.5],
  ],
}

/** A small cube as the camera should see it, with only the two middle
 *  stickers that matter colored, so it can be matched without reading. */
function CubeGuide({ front, top }: { front: Face; top: Face }) {
  const middles = { front: STICKER_COLORS[front], top: STICKER_COLORS[top], right: '#33373f' }
  return (
    <svg className="cube-guide" viewBox="0 0 110 112" aria-hidden="true">
      <polygon points="4,36 32,6 106,6 106,78 78,108 4,108" fill="#0b0b0b" />
      {(['front', 'top', 'right'] as const).flatMap((side) => {
        const [corner, along, down] = GUIDE_SIDES[side]
        return Array.from({ length: 9 }, (_, i) => {
          const [column, row] = [i % 3, Math.floor(i / 3)]
          const at = (a: number, d: number) =>
            [0, 1].map((k) => corner[k] + along[k] * (column + a) + down[k] * (row + d)).join(',')
          return (
            <polygon
              key={side + i}
              points={[at(0.06, 0.06), at(0.94, 0.06), at(0.94, 0.94), at(0.06, 0.94)].join(' ')}
              fill={i === 4 ? middles[side] : side === 'right' ? '#33373f' : '#4a4f59'}
            />
          )
        })
      })}
    </svg>
  )
}

/** How to hold the cube, as two small steps with a picture. It says "in the
 *  middle" because a mixed cube has no white side to look for, only a side
 *  with white in the middle. */
export function HoldInstruction({ face, topChanged }: { face: Face; topChanged: boolean }) {
  return (
    <div className="hold-steps">
      <CubeGuide front={face} top={TOP_REFERENCE[face]} />
      <ol>
        <li>
          Find the side with <ColorName face={face} /> in the middle. Point it at the camera.
        </li>
        <li>
          Tip the cube so <ColorName face={TOP_REFERENCE[face]} /> in the middle is on top.
          {topChanged && <span className="top-changed">This is a new top color.</span>}
        </li>
      </ol>
    </div>
  )
}

/** Said only after the user tapped Capture: until then the app can't know
 *  whether it is being shown a cube or a wall. */
export function WrongMiddle({ seen, needed }: { seen: Face; needed: Face }) {
  return (
    <p className="wrong-middle">
      The middle looks <ColorName face={seen} />. We need <ColorName face={needed} /> in the middle.
    </p>
  )
}

/** Colored bar along the top of the nine boxes, where the user is already
 *  looking. A side held turned reads perfectly but makes the cube
 *  impossible, and the camera can't notice: it only sees that one side. */
export function TopColorBar({ face }: { face: Face }) {
  const top = TOP_REFERENCE[face]
  return (
    <div
      className="top-color-bar"
      style={{
        left: TARGET_INSET,
        right: TARGET_INSET,
        height: TARGET_INSET - 8,
        background: STICKER_COLORS[top],
        color: LIGHT_COLORS.has(top) ? '#14161a' : '#fff',
      }}
    >
      <b>{FACE_COLOR_NAMES[top]}</b> middle on top
    </div>
  )
}
