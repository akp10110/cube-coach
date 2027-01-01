import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Face } from '../core/types'
import { FACE_ORDER } from '../core/facelets'
import type { ClassificationDebugInfo, ClassifiedSticker, ColorMatch, HSV, StickerSample } from '../scan/colorDetect'
import { DEFAULT_CENTROIDS, classifyColorDebug, classifySticker, sampleGrid } from '../scan/colorDetect'
import { resolveCube } from '../scan/resolveCube'
import { isDuplicateCenter, isLikelyRequestedSide } from '../scan/duplicateGuard'
import { CAPTURE_ORDER } from './scanInstructions'
import { TARGET_INSET_FRACTION } from './scanGeometry'

const SAMPLE_INTERVAL_MS = 200
/** Sampling resolution for the hidden crop canvas — independent of the
 *  visible guide's on-screen (CSS) size. */
const SAMPLE_SIZE = 180

export interface CapturedFace {
  colors: Face[]
  confidence: number[]
}

/** A face whose 9 stickers have been captured.
 *  `overrides` records manual tap-to-fix corrections by sticker index —
 *  always trusted over the classifier, and re-applied on top of every
 *  reclassification so a fix survives recalibration. */
interface StoredReading {
  samples: StickerSample[]
  overrides: Partial<Record<number, Face>>
  /** The whole viewfinder at the moment of capture, as a data URL. */
  photo: string
}

function hasAllFaces(
  stored: Partial<Record<Face, StoredReading>>,
): stored is Record<Face, StoredReading> {
  return FACE_ORDER.every((face) => stored[face] !== undefined)
}

export type CaptureMode = 'live' | 'captured'

export interface FaceCaptureOptions {
  /** Faces to capture, in order — defaults to the full 6-face `CAPTURE_ORDER`.
   *  PR-15 passes a single-face list here for "rescan face X". */
  captureOrder?: readonly Face[]
  /** Seed centroids to classify against from the start (PR-15: a rescan
   *  should benefit from the original scan's calibration instead of
   *  restarting from `DEFAULT_CENTROIDS`). */
  seedCentroids?: Readonly<Record<Face, HSV>>
  /** Whether `seedCentroids` are trustworthy calibrated centroids (vs the
   *  provisional defaults) — see `classifyColor`'s `calibrated` param. */
  seedCalibrated?: boolean
  /** Faces already captured elsewhere in this scan session (e.g. the other
   *  5 during a single-face rescan) — the duplicate-center guard checks
   *  against these too, not just faces captured by this hook instance. */
  priorFaces?: Partial<Record<Face, CapturedFace>>
}

export interface FaceCaptureApi {
  /** Attach to the same `<video>` element `useCamera` is streaming into. */
  attachVideo: (el: HTMLVideoElement | null) => void
  /** Face the cursor is currently on; `null` once `captureOrder` is done. */
  currentFace: Face | null
  /** 'live': `currentFace` has no locked capture yet — the camera feed is
   *  what's being shown/classified. 'captured': `currentFace` is already
   *  captured; the camera keeps streaming but no longer
   *  drives that face's colors. */
  mode: CaptureMode
  /** Every face is captured and the user said so with `goNext`. Capturing
   *  the last face is not enough: its photo needs checking like the rest. */
  isComplete: boolean
  /** Finalized (captured) faces so far, in the shape of core's `FaceScan`. */
  faces: Partial<Record<Face, CapturedFace>>
  /** Each captured face's photo (un-mirrored), to check its colors against. */
  photos: Partial<Record<Face, string>>
  /** Live per-sticker classification of the current camera frame — always
   *  running while active, regardless of `mode`. */
  liveStickers: ColorMatch[] | null
  /** Per-cell HSV + nearest/runner-up centroid breakdown behind the live
   *  frame's classification, for the `/dev` overlay only. */
  liveDebug: ClassificationDebugInfo[] | null
  /** The center color of a capture that was just refused because another
   *  face already has it. Only ever set by tapping the shutter: the live
   *  feed may be showing a wall. Cleared once the right center is in view. */
  refusedCenter: Face | null
  /** Shutter: classifies the current live frame and locks it as
   *  `currentFace`'s capture — 'live' mode only; a duplicate center is
   *  refused and reported as `refusedCenter`. Does not advance the cursor; the user taps Next. */
  captureNow: () => void
  /** Clears `currentFace`'s capture so it can be reshot live. */
  retake: () => void
  /** Manual tap-to-fix: sets sticker `index` of `face`'s capture to `color`.
   *  No-op if `face` isn't captured. */
  setCellColor: (face: Face, index: number, color: Face) => void
  goPrevious: () => void
  /** Moves on from a captured face; on the last one, finishes the scan. */
  goNext: () => void
  canGoPrevious: boolean
  isLastFace: boolean
  /** Current classification centroids — DEFAULT_CENTROIDS (or `seedCentroids`)
   *  until all six centers are in, then the recalibrated set. */
  centroids: Readonly<Record<Face, HSV>>
  /** Whether `centroids` are trustworthy calibrated centroids. */
  calibrated: boolean
}

/** Maps a video's native resolution to the centered square crop that
 *  matches the on-screen guide's `object-fit: cover`. Pure so it's
 *  unit-testable without a real `HTMLVideoElement`. */
export function computeCoverCrop(
  videoWidth: number,
  videoHeight: number,
): { sx: number; sy: number; side: number } {
  const side = Math.min(videoWidth, videoHeight)
  return { sx: (videoWidth - side) / 2, sy: (videoHeight - side) / 2, side }
}

/** The part of the video frame inside the on-screen corner brackets: the
 *  `object-fit: cover` square from `computeCoverCrop`, shrunk on every side
 *  by `insetFraction` of its side. `sampleGrid` splits whatever it is given
 *  into thirds, so this crop is what makes its nine cells line up with the
 *  brackets and live dots rather than with the whole viewfinder. */
export function computeTargetCrop(
  videoWidth: number,
  videoHeight: number,
  insetFraction: number,
): { sx: number; sy: number; side: number } {
  const cover = computeCoverCrop(videoWidth, videoHeight)
  const inset = cover.side * insetFraction
  return { sx: cover.sx + inset, sy: cover.sy + inset, side: cover.side - inset * 2 }
}

/**
 * Draws the in-bracket part of the current video frame onto `canvas` at
 * `SAMPLE_SIZE` and returns the resulting `ImageData` — the single frame
 * source for both the live classification tick and the shutter capture.
 */
function drawVideoFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): ImageData | null {
  if (video.readyState < 2 || !video.videoWidth) return null
  const { sx, sy, side } = computeTargetCrop(video.videoWidth, video.videoHeight, TARGET_INSET_FRACTION)
  canvas.width = SAMPLE_SIZE
  canvas.height = SAMPLE_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(video, sx, sy, side, side, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
  return ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
}

/** Longest side of the kept photo: sharp on a high-density screen, small in memory. */
const PHOTO_SIZE = 520

/** Keeps the whole viewfinder of the current frame. Must run in the same
 *  task as `drawVideoFrame` so the photo is the frame that was classified. */
function takePhoto(video: HTMLVideoElement): string {
  const { sx, sy, side } = computeCoverCrop(video.videoWidth, video.videoHeight)
  const canvas = document.createElement('canvas')
  canvas.width = PHOTO_SIZE
  canvas.height = PHOTO_SIZE
  canvas.getContext('2d')?.drawImage(video, sx, sy, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE)
  return canvas.toDataURL('image/jpeg', 0.85)
}

/** The one classification path — used for the live tick and the shutter
 *  capture, so the two can never quietly disagree (see PR history: a prior
 *  freeze-frame bug came from routing through two different pipelines). */
export function classifyFrame(
  samples: readonly StickerSample[],
  centroids: Readonly<Record<Face, HSV>>,
  calibrated: boolean,
): ClassifiedSticker[] {
  return samples.map((s) => classifySticker(s, centroids, calibrated))
}

/**
 * Drives the tap-to-capture scan flow — the full 6-face sequence, or (per
 * `options.captureOrder`) a single-face rescan. Every ~200ms the current
 * frame is classified for the live preview (the boxes over the video).
 * Tapping the shutter locks that reading onto `currentFace` — refused, and
 * reported as `refusedCenter`, if its center already belongs to another captured face; a
 * low-confidence sticker no longer blocks the capture, it's just marked (by
 * the caller, via each `CapturedFace`'s `confidence`) so it can be tapped
 * and fixed afterward. Previous/Next revisit any face in
 * `captureOrder` without losing prior captures; manual per-sticker fixes
 * (`setCellColor`) work on any captured face at any time.
 */
export function useFaceCapture(active: boolean, options: FaceCaptureOptions = {}): FaceCaptureApi {
  const captureOrder = options.captureOrder ?? CAPTURE_ORDER

  const videoElRef = useRef<HTMLVideoElement | null>(null)
  const hiddenCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const [cursorIndex, setCursorIndex] = useState(0)
  const [finished, setFinished] = useState(false)
  const [refusedCenter, setRefusedCenter] = useState<Face | null>(null)
  const [storedFaces, setStoredFaces] = useState<Partial<Record<Face, StoredReading>>>({})
  const [liveStickers, setLiveStickers] = useState<ClassifiedSticker[] | null>(null)
  const [liveDebug, setLiveDebug] = useState<ClassificationDebugInfo[] | null>(null)

  const currentFace = captureOrder[cursorIndex] ?? null
  const isLastFace = cursorIndex === captureOrder.length - 1
  const isComplete = finished && captureOrder.every((face) => storedFaces[face] !== undefined)
  const mode: CaptureMode = currentFace && storedFaces[currentFace] ? 'captured' : 'live'

  /** Derived, not stored: recomputed from `storedFaces` whenever it
   *  changes, so there's a single source of truth instead of
   *  state that has to be kept in sync via an effect. Once all six faces are
   *  in, every sticker is judged together (`resolveCube`). */
  const { centroids, calibrated, resolved } = useMemo(() => {
    if (hasAllFaces(storedFaces)) {
      const cube = resolveCube(storedFaces)
      return { centroids: cube.centroids, calibrated: true, resolved: cube.faces }
    }
    return {
      resolved: null,
      centroids: options.seedCentroids ?? DEFAULT_CENTROIDS,
      calibrated: options.seedCalibrated ?? false,
    }
  }, [storedFaces, options.seedCentroids, options.seedCalibrated])

  /** Classifies a stored reading's 9 samples against the current centroids,
   *  with manual overrides (always confidence 1) applied on top. Always
   *  routes through `classifyFrame` — see its doc comment for why that
   *  matters. */
  const classifyReading = useCallback(
    (reading: StoredReading): ColorMatch[] => {
      const classified = classifyFrame(reading.samples, centroids, calibrated)
      return classified.map((c, i) => {
        const override = reading.overrides[i]
        return override !== undefined ? { color: override, confidence: 1 } : c
      })
    },
    [centroids, calibrated],
  )

  const faces = useMemo(() => {
    const result: Partial<Record<Face, CapturedFace>> = {}
    for (const face of FACE_ORDER) {
      const stored = storedFaces[face]
      if (!stored) continue
      const classified = resolved ? resolved[face] : classifyReading(stored)
      result[face] = { colors: classified.map((c) => c.color), confidence: classified.map((c) => c.confidence) }
    }
    return result
  }, [storedFaces, classifyReading, resolved])

  const photos = useMemo(() => {
    const result: Partial<Record<Face, string>> = {}
    for (const face of FACE_ORDER) if (storedFaces[face]) result[face] = storedFaces[face].photo
    return result
  }, [storedFaces])

  /** Center colors already spoken for — this instance's own captures plus
   *  any carried in from a wider scan session (PR-15 rescan). */
  const existingCenters = useMemo(() => {
    const own = FACE_ORDER.flatMap((face) => (faces[face] ? [faces[face]!.colors[4]] : []))
    const prior = options.priorFaces
      ? FACE_ORDER.flatMap((face) => {
          const captured = options.priorFaces?.[face]
          return captured ? [captured.colors[4]] : []
        })
      : []
    return [...own, ...prior]
  }, [faces, options.priorFaces])

  /** Whether another captured face already has this reading's center. */
  const isDuplicate = useCallback(
    (stickers: readonly ClassifiedSticker[], face: Face): boolean => {
      const capturedCenters = FACE_ORDER.flatMap((f) => {
        const stored = storedFaces[f]
        return stored ? [stored.samples[4].hsv] : []
      })
      if (isLikelyRequestedSide(stickers[4].hsv, face, centroids, capturedCenters)) return false
      return isDuplicateCenter(stickers[4].color, existingCenters)
    },
    [storedFaces, centroids, existingCenters],
  )

  useEffect(() => {
    if (!active) return undefined

    hiddenCanvasRef.current ??= document.createElement('canvas')
    const canvas = hiddenCanvasRef.current

    const tick = () => {
      const video = videoElRef.current
      if (!video) return
      const image = drawVideoFrame(video, canvas)
      if (!image) return

      const samples = sampleGrid(image)
      const classified = classifyFrame(samples, centroids, calibrated)
      setLiveStickers(classified)
      if (classified[4].color === currentFace) setRefusedCenter(null)
      if (import.meta.env.DEV) {
        setLiveDebug(samples.map((s) => classifyColorDebug(s.hsv, centroids)))
      }
    }

    const interval = setInterval(tick, SAMPLE_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [active, centroids, calibrated, currentFace])

  const captureNow = useCallback(() => {
    if (mode !== 'live' || !currentFace) return
    const video = videoElRef.current
    hiddenCanvasRef.current ??= document.createElement('canvas')
    const canvas = hiddenCanvasRef.current
    if (!video) return
    const image = drawVideoFrame(video, canvas)
    if (!image) return
    const samples = sampleGrid(image)
    const classified = classifyFrame(samples, centroids, calibrated)
    if (isDuplicate(classified, currentFace)) {
      setRefusedCenter(classified[4].color)
      return
    }
    setRefusedCenter(null)
    const photo = takePhoto(video)

    setStoredFaces((prev) => ({ ...prev, [currentFace]: { samples, overrides: {}, photo } }))
  }, [mode, currentFace, centroids, calibrated, isDuplicate])

  const retake = useCallback(() => {
    if (!currentFace || !storedFaces[currentFace]) return
    setStoredFaces((prev) => {
      const next = { ...prev }
      delete next[currentFace]
      return next
    })
  }, [currentFace, storedFaces])

  const setCellColor = useCallback((face: Face, index: number, color: Face) => {
    setStoredFaces((prev) => {
      const stored = prev[face]
      if (!stored) return prev
      return { ...prev, [face]: { ...stored, overrides: { ...stored.overrides, [index]: color } } }
    })
  }, [])

  const goPrevious = useCallback(() => {
    setRefusedCenter(null)
    setCursorIndex((i) => Math.max(0, i - 1))
  }, [])

  const goNext = useCallback(() => {
    if (mode !== 'captured') return
    if (isLastFace) setFinished(true)
    else setCursorIndex((i) => i + 1)
  }, [mode, isLastFace])

  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el
  }, [])

  return {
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
    canGoPrevious: cursorIndex > 0,
    isLastFace,
    centroids,
    calibrated,
  }
}
