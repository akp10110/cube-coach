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
import { HoldInstruction, TopColorBar, WrongMiddle } from './TopColorGuide'

export interface ScanCompleteResult {
  faces: Partial<Record<Face, CapturedFace>>
  photos: Partial<Record<Face, string>>
  centroids: Readonly<Record<Face, HSV>>
  calibrated: boolean
}

export interface ScanScreenProps {
  /** Escape hatch for the permission-denied / no-camera states (PR-12 scope). */
  onEnterColorsManually: () => void
  /** Fires once every side in `captureOrder` is captured and the user has
   *  checked the last one. */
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
 * ground truth. Nothing moves on, the last side included, until they say so. Fixed U,R,F,D,L,B order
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
    refusedCenter,
    captureNow,
    retake,
    setCellColor,
    goPrevious,
    goNext,
    canGoPrevious,
    isLastFace,
    centroids,
    calibrated,
  } = useFaceCapture(status === 'ready', {
    captureOrder,
    seedCentroids,
    seedCalibrated,
    priorFaces,
  })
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

  const progressPill =
    currentFace && !isComplete ? faceProgress(currentFace) : 'All 6 sides scanned'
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
            <p className="scan-complete-title">All 6 sides scanned!</p>
          </div>
        ) : (
          currentFace && (
            <>
              {captured ? (
                <div className="scan-check">
                  <p className="scan-check-title">Do the colors match your cube?</p>
                  <p>Tap a box to fix a color.</p>
                </div>
              ) : (
                <HoldInstruction
                  face={currentFace}
                  topChanged={topColorChanged(currentFace, captureOrder ?? CAPTURE_ORDER)}
                />
              )}
              <div aria-live="polite">
                {refusedCenter && <WrongMiddle seen={refusedCenter} needed={currentFace} />}
              </div>
              <div className="scan-viewport" style={{ width: GUIDE_SIZE, height: GUIDE_SIZE }}>
                <video
                  ref={attachVideoAndCamera}
                  className={'scan-video' + (mirrored ? ' is-mirrored' : '')}
                  autoPlay
                  playsInline
                  muted
                />
                {photo && (
                  <img
                    src={photo}
                    alt=""
                    className={'scan-video' + (mirrored ? ' is-mirrored' : '')}
                  />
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

              <div className="scan-controls">
                {captured ? (
                  <button type="button" className="btn-primary btn-done" onClick={handleNext}>
                    {!isLastFace
                      ? 'Looks good, next side'
                      : captureOrder?.length === 1
                        ? 'Use this photo'
                        : 'All done, check my cube'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="scan-capture-btn"
                      aria-label="Take the photo"
                      disabled={!liveStickers}
                      onClick={handleCapture}
                    >
                      <span />
                    </button>
                    <p className="hint">Tap to take the photo</p>
                  </>
                )}
                <div className="scan-links">
                  {captured && (
                    <button type="button" className="btn-link" onClick={handleRetake}>
                      Retake
                    </button>
                  )}
                  {canGoPrevious && (
                    <button type="button" className="btn-link" onClick={handlePrevious}>
                      Back to the side before
                    </button>
                  )}
                </div>
              </div>

              {!captured && currentFace === CAPTURE_ORDER[0] && (
                <p className="scan-tip">
                  The middle sticker never moves. It tells you which side is which.
                </p>
              )}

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
