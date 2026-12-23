import { useState } from 'react'
import type { Face, FaceletString } from '../core/types'
import { SOLVED } from '../core/types'
import { FACE_ORDER, FACE_POSITIONS, faceOf, setFaceletAt } from '../core/facelets'
import { localizeIssue, validate } from '../core/validate'
import { FACE_COLOR_NAMES, STICKER_COLORS } from '../render/colors'
import { CROSS_LAYOUT } from './crossLayout'
import { ConfirmSticker } from './ConfirmSticker'
import { describeIssue } from './describeIssue'
import { describeProblemPieces } from './describeProblemPieces'
import { stickersToCheck } from './reviewFaces'

export interface EditScreenProps {
  /** Called with the validated cube state once the user confirms it. */
  onSolveThisCube: (state: FaceletString) => void
  /** PR-15: seed the editor from a scanned cube instead of SOLVED. */
  initialState?: FaceletString
  /** Stickers the scan was unsure about, to confirm one by one. Outlined
   *  differently from the pieces `validate()` rejects. */
  lowConfidencePositions?: ReadonlySet<number>
  /** PR-15: present when arriving from a scan review; offers picking a face
   *  to rescan instead of correcting it by hand. Gets the current colors and
   *  what is still unsure, so fixes made here aren't lost. */
  onRescanFace?: (face: Face, state: FaceletString, unsure: ReadonlySet<number>) => void
  /** Each scanned face's photo, shown next to the sticker being confirmed. */
  photos?: Partial<Record<Face, string>>
}

/** PR-10/15: the unfolded cube editor — manual color entry (the permanent
 *  fallback to camera scanning, D7/Phase 5) and, reusing this same
 *  component, the post-scan review screen. Centers stay fixed since they
 *  define the color scheme (D3); every other sticker is paintable from the
 *  6-color palette. A live `validate()` banner gates "Solve this cube". */
export function EditScreen({
  onSolveThisCube,
  initialState,
  lowConfidencePositions,
  onRescanFace,
  photos,
}: EditScreenProps) {
  const [state, setState] = useState<FaceletString>(initialState ?? SOLVED)
  const [selectedColor, setSelectedColor] = useState<Face>('U')
  const [confirmed, setConfirmed] = useState<ReadonlySet<number>>(new Set())
  const [pickingRescanFace, setPickingRescanFace] = useState(false)

  const result = validate(state)
  const firstIssue = result.issues[0] ?? null

  // PR-11: the offending stickers for the banner's issue, where it can be
  // localized to specific pieces (bad piece, twisted corner, flipped edge).
  const issuePositions = firstIssue ? localizeIssue(state, firstIssue) : []
  const problemPositions = new Set(issuePositions)
  const unsurePositions = new Set(
    [...(lowConfidencePositions ?? [])].filter((position) => !confirmed.has(position)),
  )
  const toCheck = lowConfidencePositions
    ? stickersToCheck(state, lowConfidencePositions, confirmed)
    : []
  const asking = toCheck.length > 0 ? toCheck[0] : undefined
  const askingFace = asking === undefined ? undefined : FACE_ORDER[Math.floor(asking / 9)]

  function setSticker(face: Face, index: number, color: Face) {
    if (index === 4) return // centers are fixed
    setState((prev) => setFaceletAt(prev, face, index, color))
    setConfirmed((prev) => new Set(prev).add(FACE_POSITIONS[face][index]))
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
            photo={photos?.[askingFace]}
            remaining={toCheck.length}
            onConfirm={(color) => setSticker(askingFace, asking % 9, color)}
            onConfirmAll={
              firstIssue
                ? undefined
                : () =>
                    setConfirmed((prev) => new Set([...prev, ...(lowConfidencePositions ?? [])]))
            }
          />
        )}

        {firstIssue && (
          <div className="validation-banner">
            <p>
              {(firstIssue.kind === 'invalid-piece' && describeProblemPieces(state)) ||
                describeIssue(firstIssue)}
            </p>
            {onRescanFace && asking === undefined && (
              <p>
                Compare each side with your cube and tap any sticker that differs, or rescan a face.
              </p>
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
                  onClick={() => onRescanFace(face, state, unsurePositions)}
                />
              ))}
            </div>
          ) : (
            <button className="btn-link" onClick={() => setPickingRescanFace(true)}>
              Rescan a face
            </button>
          ))}

        <button
          className="btn-primary"
          disabled={!result.ok}
          onClick={() => onSolveThisCube(state)}
        >
          Solve this cube
        </button>
      </div>
    </main>
  )
}
