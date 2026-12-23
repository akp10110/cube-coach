/**
 * Shared geometry for the scan viewfinder. The corner brackets and live dots
 * (ScanScreen) and the pixel sampler (useFaceCapture) must agree on where
 * the target face is. They used to disagree: the overlay framed the middle
 * of the viewfinder while the sampler split the whole frame into thirds, so
 * edge and corner stickers were read from outside the brackets.
 */

/** Square viewfinder side length in CSS pixels (design-mocks.html screen 3). */
export const GUIDE_SIZE = 260
/** Inset of the corner brackets / live-dots grid from the viewport edge. */
export const TARGET_INSET = 36
/** The inset as a fraction of the viewfinder side, so it can be applied to
 *  the video's native resolution as well as to CSS pixels. */
export const TARGET_INSET_FRACTION = TARGET_INSET / GUIDE_SIZE

/** Screen column (0..2) at which sticker `index`'s overlay dot is drawn.
 *  Samples always come from the un-mirrored camera frame, which is the
 *  face's true left-to-right layout; when the preview is CSS-mirrored (the
 *  desktop webcam), what the user sees is flipped, so the dot for column 0
 *  belongs on the right. */
export function overlayColumn(index: number, mirrored: boolean): number {
  const col = index % 3
  return mirrored ? 2 - col : col
}
