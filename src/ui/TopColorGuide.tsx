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

/** "Show red, with white on top", plus a reminder when the top color is not
 *  the same as for the side before. */
export function HoldInstruction({ face, topChanged }: { face: Face; topChanged: boolean }) {
  return (
    <>
      Show <ColorName face={face} />, with <ColorName face={TOP_REFERENCE[face]} /> on top
      {topChanged && (
        <span className="top-changed">
          New top color: turn the cube so {FACE_COLOR_NAMES[TOP_REFERENCE[face]]} is up
        </span>
      )}
    </>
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
      <b>{FACE_COLOR_NAMES[top]}</b> side up
    </div>
  )
}
