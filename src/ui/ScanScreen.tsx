import { useCallback, useEffect, useState } from 'react'
import type { Face } from '../core/types'
import { FACE_ORDER } from '../core/facelets'
import type { HSV } from '../scan/colorDetect'
import { FACE_COLOR_NAMES, STICKER_COLORS } from '../render/colors'
import { CAPTURE_ORDER, faceProgress, topColorChanged } from './scanInstructions'
import { useCamera } from './useCamera'
import { useFaceCapture } from './useFaceCapture'
import type { CapturedFace } from './useFaceCapture'
import { GUIDE_SIZE } from './scanGeometry'
import { StickerBoxes } from './StickerBoxes'
import { HoldInstruction, TopColorBar } from './TopColorGuide'

export interface ScanCompleteResult {
  faces: Partial<Record<Face, CapturedFace>>
  photos: Partial<Record<Face, string>>
  centroids: Readonly<Record<Face, HSV>>
  calibrated: boolean
}

export interface ScanScreenProps {
  /** Escape hatch for the permission-denied / no-camera states (PR-12 scope). */
  onEnterColorsManually: () => void
  /** Fires once `captureOrder` finishes. */
  onScanComplete: (result: ScanCompleteResult) => void
  /** Faces this instance should still capture, in order. Defaults to the
   *  full U,R,F,D,L,B sequence. Pass the faces not yet done to resume a
   *  scan interrupted by a refresh, or a single face for "Rescan face X". */
  captureOrder?: readonly Face[]
  /** Faces already captured in a previous scan/instance — e.g. the other 5
   *  when resuming or rescanning. The duplicate check covers them too; this instance still only classifies and reports the faces in
   *  `captureOrder`. */
  priorFaces?: Partial<Record<Face, CapturedFace>>
  /** Seed centroids so a resume/rescan benefits from a prior calibration
   *  instead of restarting from `DEFAULT_CENTROIDS`. */
  seedCentroids?: Readonly<Record<Face, HSV>>
  seedCalibrated?: boolean
}

/**
 * Tap-to-capture scan flow. Nine boxes over the camera show where each
 * sticker goes and the color read from it (`StickerBoxes`). Capture locks
 * the face and holds its photo behind the boxes, so a misread is easy to
 * spot and tap to fix — the classifier's read is a suggestion, the user is
 * ground truth. Previous/Next move between faces. Fixed U,R,F,D,L,B order
 * (or a resumed/single-face subset).
 */
export function ScanScreen({
  onEnterColorsManually,
  onScanComplete,
  captureOrder,
  priorFaces,
  seedCentroids,
  seedCalibrated,
}: ScanScreenProps) {
  const { videoRef, status, errorKind, mirrored } = useCamera()
  const {
    attachVideo,
    currentFace,
    mode,
    isComplete,
    faces,
    photos,
    liveStickers,
    liveDebug,
    duplicateMessage,
    captureNow,
    retake,
    setCellColor,
    goPrevious,
    goNext,
    canGoPrevious,
    canGoNext,
    centroids,
    calibrated,
  } = useFaceCapture(status === 'ready', { captureOrder, seedCentroids, seedCalibrated, priorFaces })
  const [editingIndex, setEditingIndex] = useState<number | null>(null)

  useEffect(() => {
    if (isComplete) onScanComplete({ faces, photos, centroids, calibrated })
    // Fires exactly once per scan: `isComplete` flips false -> true and stays
    // true, so this effect body only runs on that single transition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isComplete])

  // Must stay stable across renders; see `videoRef` in useCamera.
  const attachVideoAndCamera = useCallback(
    (el: HTMLVideoElement | null) => {
      videoRef(el)
      attachVideo(el)
    },
    [videoRef, attachVideo],
  )

  const handlePrevious = () => {
    setEditingIndex(null)
    goPrevious()
  }
  const handleNext = () => {
    setEditingIndex(null)
    goNext()
  }
  const handleCapture = () => {
    setEditingIndex(null)
    captureNow()
  }
  const handleRetake = () => {
    setEditingIndex(null)
    retake()
  }

  const progressPill = currentFace && !isComplete ? faceProgress(currentFace, mode === 'captured') : 'All 6 faces scanned'
  const captured = currentFace && mode === 'captured' ? faces[currentFace] : undefined
  const photo = currentFace && mode === 'captured' ? photos[currentFace] : undefined
  const boxStickers = captured
    ? captured.colors.map((color, i) => ({ color, confidence: captured.confidence[i] }))
    : liveStickers
  const editingColor = editingIndex !== null ? captured?.colors[editingIndex] : undefined

  return (
    <main className="app-shell scan-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            ◆
          </span>
          <span>CubeCoach</span>
        </div>
        <span className="pill">{progressPill}</span>
      </header>

      <div className="scan-body">
        {status === 'error' ? (
          <div className="scan-error">
            <p className="scan-error-title">
              {errorKind === 'no-camera' ? 'No camera found' : 'Camera access needed'}
            </p>
            <p className="scan-error-detail">
              {errorKind === 'no-camera'
                ? "We couldn't find a camera on this device."
                : "Allow camera access for this site in your browser's settings, then reload the page."}
            </p>
            <button className="btn-primary" onClick={onEnterColorsManually}>
              Enter colors manually instead
            </button>
          </div>
        ) : isComplete ? (
          <div className="scan-complete">
            <p className="scan-complete-title">All 6 faces scanned!</p>
          </div>
        ) : (
          currentFace && (
            <>
              <p className={'scan-instruction' + (duplicateMessage ? ' is-notice' : '')}>
                {mode === 'captured'
                  ? 'Check the colors. Tap a box to fix it, then tap Next.'
                  : (duplicateMessage ?? (
                      <HoldInstruction
                        face={currentFace}
                        topChanged={topColorChanged(currentFace, captureOrder ?? CAPTURE_ORDER)}
                      />
                    ))}
              </p>
              <div className="scan-viewport" style={{ width: GUIDE_SIZE, height: GUIDE_SIZE }}>
                <video
                  ref={attachVideoAndCamera}
                  className={'scan-video' + (mirrored ? ' is-mirrored' : '')}
                  autoPlay
                  playsInline
                  muted
                />
                {photo && (
                  <img src={photo} alt="" className={'scan-video' + (mirrored ? ' is-mirrored' : '')} />
                )}
                <TopColorBar face={currentFace} />
                <StickerBoxes
                  stickers={boxStickers}
                  mirrored={mirrored}
                  selectedIndex={editingIndex}
                  onTap={
                    captured
                      ? (index) => setEditingIndex((prev) => (prev === index ? null : index))
                      : undefined
                  }
                />
                {status === 'starting' && <p className="scan-starting">Starting camera…</p>}
              </div>

              {captured && editingIndex !== null && (
                <div
                  className="palette scan-palette"
                  role="group"
                  aria-label="Pick the right color for this sticker"
                >
                  {FACE_ORDER.map((face) => (
                    <button
                      key={face}
                      type="button"
                      className={'palette-swatch' + (editingColor === face ? ' is-selected' : '')}
                      style={{ background: STICKER_COLORS[face] }}
                      aria-label={FACE_COLOR_NAMES[face]}
                      aria-pressed={editingColor === face}
                      onClick={() => {
                        setCellColor(currentFace, editingIndex, face)
                        setEditingIndex(null)
                      }}
                    />
                  ))}
                </div>
              )}

              <div className="scan-controls-row">
                <button
                  type="button"
                  className="scan-nav-btn"
                  disabled={!canGoPrevious}
                  onClick={handlePrevious}
                >
                  Previous
                </button>
                {mode === 'live' ? (
                  <button
                    type="button"
                    className="scan-capture-btn"
                    aria-label="Capture this face"
                    disabled={!liveStickers || !!duplicateMessage}
                    onClick={handleCapture}
                  >
                    <span />
                  </button>
                ) : (
                  <button type="button" className="btn-secondary" onClick={handleRetake}>
                    Retake
                  </button>
                )}
                <button type="button" className="scan-nav-btn" disabled={!canGoNext} onClick={handleNext}>
                  Next
                </button>
              </div>

              {import.meta.env.DEV && liveDebug && (
                <div className="scan-dev-overlay" aria-hidden="true">
                  {liveDebug.map((d, i) => (
                    <div key={i}>
                      [{i}] h{d.hsv.h.toFixed(0)}° s{d.hsv.s.toFixed(2)} v{d.hsv.v.toFixed(2)} →{' '}
                      {d.bestFace}(Δ{d.bestDistance.toFixed(2)}) next {d.runnerUpFace}(Δ
                      {d.runnerUpDistance.toFixed(2)}) margin {d.margin.toFixed(2)}
                    </div>
                  ))}
                </div>
              )}
            </>
          )
        )}
      </div>
    </main>
  )
}
