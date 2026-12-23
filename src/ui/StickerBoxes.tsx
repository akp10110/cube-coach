import type { ColorMatch } from '../scan/colorDetect'
import { LOW_CONFIDENCE_THRESHOLD } from '../scan/colorDetect'
import { FACE_COLOR_NAMES, STICKER_COLORS } from '../render/colors'
import { GUIDE_SIZE, TARGET_INSET, overlayColumn } from './scanGeometry'

export interface StickerBoxesProps {
  /** Nine stickers in facelet order, or null before the first camera frame. */
  stickers: readonly ColorMatch[] | null
  /** Must match the video's mirroring so each box shows its own sticker. */
  mirrored: boolean
  /** Sticker whose color is being changed, if any. */
  selectedIndex: number | null
  /** Set once the face is captured; the boxes are not tappable before that. */
  onTap?: (index: number) => void
}

const POSITIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8]

/** Nine boxes over the camera view: where to line up each sticker, and the
 *  color read from it. They sit exactly on the sampled area and face the
 *  same way as the video, so the two can be compared at a glance. */
export function StickerBoxes({ stickers, mirrored, selectedIndex, onTap }: StickerBoxesProps) {
  return (
    <div
      className="sticker-boxes"
      style={{ inset: TARGET_INSET, width: GUIDE_SIZE - TARGET_INSET * 2 }}
    >
      {POSITIONS.map((position) => {
        const index = Math.floor(position / 3) * 3 + overlayColumn(position, mirrored)
        const sticker = stickers?.[index]
        const unsure = !!sticker && sticker.confidence < LOW_CONFIDENCE_THRESHOLD
        return (
          <button
            key={position}
            type="button"
            className={
              'sticker-box' +
              (unsure ? ' is-unsure' : '') +
              (selectedIndex === index ? ' is-selected' : '')
            }
            disabled={!onTap}
            aria-label={
              `Sticker ${position + 1}: ` +
              (sticker ? FACE_COLOR_NAMES[sticker.color] : 'not read yet') +
              (unsure ? ' (unsure)' : '')
            }
            onClick={() => onTap?.(index)}
          >
            {sticker && <span style={{ background: STICKER_COLORS[sticker.color] }} />}
          </button>
        )
      })}
    </div>
  )
}
