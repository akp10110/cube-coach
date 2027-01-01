import { useMemo, useState } from 'react'
import type { Face, FaceletString } from '../core/types'
import { SOLVED } from '../core/types'
import { FACE_ORDER, FACE_POSITIONS, faceOf } from '../core/facelets'
import type { SideTurns } from '../core/turnedSides'
import { turnedFaces } from '../core/turnedSides'
import { validate } from '../core/validate'
import { FACE_COLOR_NAMES, STICKER_COLORS } from '../render/colors'
import { CROSS_LAYOUT } from './crossLayout'
import { ConfirmSticker } from './ConfirmSticker'
import { stickersToCheck } from './reviewFaces'
import { findReviewProblem, nameSides } from './reviewProblem'
import { setReviewSticker, startReview, straighten } from './reviewState'

/** A side's photo, and the clockwise quarter turns to show it upright. */
export interface ReviewPhoto {
  url: string
  turns: number
}

export interface EditScreenProps {
  /** Called with the validated cube state once the user confirms it. */
  onSolveThisCube: (state: FaceletString) => void
  /** What the main button says, when the cube isn't going to be solved for them. */
  doneLabel?: string
  /** PR-15: seed the editor from a scanned cube instead of SOLVED. */
  initialState?: FaceletString
  /** Stickers the scan was unsure about, to confirm one by one. Outlined
   *  differently from the pieces `validate()` rejects. */
  lowConfidencePositions?: ReadonlySet<number>
  /** PR-15: present when arriving from a scan review; offers picking a face
   *  to rescan instead of correcting it by hand. Gets the current colors and
   *  what is still unsure, so fixes made here aren't lost, and how far each
   *  side was turned since `photos` were taken. */
  onRescanFace?: (
    face: Face,
    state: FaceletString,
    unsure: ReadonlySet<number>,
    turns: SideTurns,
  ) => void
  /** Each scanned face's photo, shown next to the sticker being confirmed. */
  photos?: Partial<Record<Face, ReviewPhoto>>
}

/** PR-10/15: the unfolded cube editor — manual color entry (the permanent
 *  fallback to camera scanning, D7/Phase 5) and, reusing this same
 *  component, the post-scan review screen. Centers stay fixed since they
 *  define the color scheme (D3); every other sticker is paintable from the
 *  6-color palette. A live banner with the one
 *  most useful problem gates "Solve this cube". */
export function EditScreen({
  onSolveThisCube,
  doneLabel = 'Solve this cube',
  initialState,
  lowConfidencePositions,
  onRescanFace,
  photos,
}: EditScreenProps) {
  const fromScan = lowConfidencePositions !== undefined
  const [review, setReview] = useState(() => {
    const scanned = startReview(initialState ?? SOLVED, lowConfidencePositions)
    return fromScan ? straighten(scanned) : scanned
  })
  const { state, confirmed, turns } = review
  const [selectedColor, setSelectedColor] = useState<Face>('U')
  const [pickingRescanFace, setPickingRescanFace] = useState(false)

  const solvable = useMemo(() => validate(state).ok, [state])
  const problem = useMemo(() => findReviewProblem(state, fromScan), [state, fromScan])
  const turned = turnedFaces(turns)

  const problemPositions = new Set(problem?.positions)
  const unsurePositions = new Set([...review.unsure].filter((position) => !confirmed.has(position)))
  // With whole sides turned, every piece looks wrong; asking about them all
  // would be dozens of questions with nothing to fix.
  const toCheck = !fromScan
    ? []
    : problem?.wholeSides
      ? [...unsurePositions]
      : stickersToCheck(state, review.unsure, confirmed)
  const asking = toCheck.length > 0 ? toCheck[0] : undefined
  const askingFace = asking === undefined ? undefined : FACE_ORDER[Math.floor(asking / 9)]

  function setSticker(face: Face, index: number, color: Face) {
    if (index === 4) return // centers are fixed
    setReview((prev) => {
      const next = setReviewSticker(prev, face, index, color)
      return fromScan ? straighten(next) : next
    })
  }

  return (
    <main className="app-shell edit-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            ◆
          </span>
          <span>CubeCoach</span>
        </div>
        <span className="sub">{onRescanFace ? 'Check the scan' : 'Tap a sticker to paint it'}</span>
      </header>

      <div className="edit-body">
        <div className="edit-cross">
          {FACE_ORDER.map((face) => (
            <div
              key={face}
              className="face-block"
              style={{ gridColumn: CROSS_LAYOUT[face].column, gridRow: CROSS_LAYOUT[face].row }}
            >
              {faceOf(state, face).map((color, index) => {
                const position = FACE_POSITIONS[face][index]
                const isProblem = problemPositions.has(position)
                const isUnsure = unsurePositions.has(position)
                return (
                  <button
                    key={index}
                    type="button"
                    className={
                      'sticker' +
                      (index === 4 ? ' sticker-center' : '') +
                      (isUnsure ? ' sticker-unsure' : '') +
                      (isProblem ? ' sticker-problem' : '') +
                      (position === asking ? ' sticker-asking' : '')
                    }
                    style={{ background: STICKER_COLORS[color] }}
                    aria-label={
                      `${face} face, sticker ${index + 1}: ${FACE_COLOR_NAMES[color]}` +
                      (isProblem ? ' (problem piece)' : '') +
                      (isUnsure ? ' (unsure)' : '')
                    }
                    disabled={index === 4}
                    onClick={() => setSticker(face, index, selectedColor)}
                  />
                )
              })}
            </div>
          ))}
        </div>

        <div className="palette" role="group" aria-label="Sticker color">
          {FACE_ORDER.map((face) => (
            <button
              key={face}
              type="button"
              className={'palette-swatch' + (face === selectedColor ? ' is-selected' : '')}
              style={{ background: STICKER_COLORS[face] }}
              aria-label={FACE_COLOR_NAMES[face]}
              aria-pressed={face === selectedColor}
              onClick={() => setSelectedColor(face)}
            />
          ))}
        </div>

        {asking !== undefined && askingFace && (
          <ConfirmSticker
            key={asking}
            face={askingFace}
            index={asking % 9}
            color={state[asking] as Face}
            photo={photos?.[askingFace]?.url}
            remaining={toCheck.length}
            onConfirm={(color) => setSticker(askingFace, asking % 9, color)}
            photoTurns={(photos?.[askingFace]?.turns ?? 0) + turns[askingFace]}
            onConfirmAll={
              solvable
                ? () =>
                    setReview((prev) => ({
                      ...prev,
                      confirmed: new Set([...prev.confirmed, ...prev.unsure]),
                    }))
                : undefined
            }
          />
        )}

        {solvable && turned.length > 0 && (
          <p className="turned-note">We turned the {nameSides(turned)} to match your cube.</p>
        )}

        {problem && (
          <div className="validation-banner">
            <p>{problem.message}</p>
            {onRescanFace && problem.sides.length > 0 && (
              <div className="rescan-sides">
                {problem.sides.map((face) => (
                  <button
                    key={face}
                    type="button"
                    onClick={() => onRescanFace(face, state, unsurePositions, turns)}
                  >
                    <i style={{ background: STICKER_COLORS[face] }} aria-hidden="true" />
                    Rescan {FACE_COLOR_NAMES[face]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {onRescanFace &&
          (pickingRescanFace ? (
            <div className="palette" role="group" aria-label="Face to rescan">
              {FACE_ORDER.map((face) => (
                <button
                  key={face}
                  type="button"
                  className="palette-swatch"
                  style={{ background: STICKER_COLORS[face] }}
                  aria-label={`Rescan ${FACE_COLOR_NAMES[face]}`}
                  onClick={() => onRescanFace(face, state, unsurePositions, turns)}
                />
              ))}
            </div>
          ) : (
            <button className="btn-link" onClick={() => setPickingRescanFace(true)}>
              Rescan a face
            </button>
          ))}

        <button className="btn-primary" disabled={!solvable} onClick={() => onSolveThisCube(state)}>
          {doneLabel}
        </button>
      </div>
    </main>
  )
}
