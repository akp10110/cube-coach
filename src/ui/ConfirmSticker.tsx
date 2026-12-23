import { useState } from 'react'
import type { Face } from '../core/types'
import { FACE_ORDER } from '../core/facelets'
import { FACE_COLOR_NAMES, STICKER_COLORS } from '../render/colors'
import { TARGET_INSET_FRACTION } from './scanGeometry'

export interface ConfirmStickerProps {
  face: Face
  index: number
  color: Face
  /** That face's captured photo; missing after a page reload. */
  photo: string | undefined
  /** Clockwise quarter turns that show the photo the way the side now is. */
  photoTurns: number
  remaining: number
  /** Called with the right color, whether it was kept or changed. */
  onConfirm: (color: Face) => void
  /** Accepts everything still unsure. Omitted while the cube is impossible. */
  onConfirmAll?: () => void
}

/** Asks about one unsure sticker, next to the photo it was read from. Mount
 *  with a `key` per sticker so the color picker closes between questions. */
export function ConfirmSticker({
  face,
  index,
  color,
  photo,
  photoTurns,
  remaining,
  onConfirm,
  onConfirmAll,
}: ConfirmStickerProps) {
  const [changing, setChanging] = useState(false)
  const cell = (1 - TARGET_INSET_FRACTION * 2) / 3
  const percent = (fraction: number) => `${fraction * 100}%`

  return (
    <section className="confirm-card" aria-label="Check unsure stickers">
      {photo && (
        <div className="confirm-photo">
          <img
            style={{ transform: `rotate(${photoTurns * 90}deg)` }}
            src={photo}
            alt={`Your photo of the ${FACE_COLOR_NAMES[face]} side`}
          />
          <span
            style={{
              left: percent(TARGET_INSET_FRACTION + cell * (index % 3)),
              top: percent(TARGET_INSET_FRACTION + cell * Math.floor(index / 3)),
              width: percent(cell),
              height: percent(cell),
            }}
          />
        </div>
      )}
      <div className="confirm-body">
        <p>
          Is this sticker <strong>{FACE_COLOR_NAMES[color]}</strong>
          <i style={{ background: STICKER_COLORS[color] }} aria-hidden="true" />?
        </p>
        <p className="confirm-where">
          On the {FACE_COLOR_NAMES[face]} side · {remaining} to check
        </p>
        {changing ? (
          <div className="palette confirm-palette" role="group" aria-label="Pick the right color">
            {FACE_ORDER.map((option) => (
              <button
                key={option}
                type="button"
                className="palette-swatch"
                style={{ background: STICKER_COLORS[option] }}
                aria-label={FACE_COLOR_NAMES[option]}
                onClick={() => onConfirm(option)}
              />
            ))}
          </div>
        ) : (
          <div className="confirm-actions">
            <button type="button" onClick={() => onConfirm(color)}>
              Yes
            </button>
            <button type="button" onClick={() => setChanging(true)}>
              Change
            </button>
          </div>
        )}
        {onConfirmAll && remaining > 1 && (
          <button type="button" className="btn-link confirm-all" onClick={onConfirmAll}>
            All {remaining} look right
          </button>
        )}
      </div>
    </section>
  )
}
