import type { Face } from '../core/types'

/**
 * Single source of truth for sticker colors (D7/section 9 design tokens).
 * Reused by the 3D renderer, the 2D unfolded editor (PR-10), and the scan
 * preview overlay (PR-12+) so all three views agree on what "red" means.
 */
export const STICKER_COLORS: Readonly<Record<Face, string>> = {
  U: '#F5F5F0',
  D: '#FFD500',
  F: '#009B48',
  B: '#0046AD',
  R: '#B71234',
  L: '#FF5800',
}

/** Plain-language name for each face's fixed center color — centers never
 *  move, so these reliably name a side on the user's physical cube. Read
 *  by `describeLayer` (PR-08) for the solve screen's move card copy. */
export const FACE_COLOR_NAMES: Readonly<Record<Face, string>> = {
  U: 'white',
  D: 'yellow',
  F: 'green',
  B: 'blue',
  R: 'red',
  L: 'orange',
}

/** Body color for the plastic faces not covered by a sticker. */
export const CUBE_BODY_COLOR = '#0A0A0A'

/** The one interface accent (section 9 design tokens) — never a sticker
 *  color, so a rotation cue can never be mistaken for cube state. */
export const ACCENT_COLOR = '#8B7CF6'

/** Page background, also behind the cube. */
export const STAGE_COLOR = '#14161B'

/** How far stickers that don't move fade into the background while a move
 *  is explained (section 9 rule 8). A mix, not transparency: see-through
 *  stickers showed the inside of the cube. */
const CUE_DIM = 0.67

export function dimColor(hex: string): string {
  const channel = (color: string, i: number) => parseInt(color.slice(1 + i * 2, 3 + i * 2), 16)
  return (
    '#' +
    [0, 1, 2]
      .map((i) => Math.round(channel(hex, i) * (1 - CUE_DIM) + channel(STAGE_COLOR, i) * CUE_DIM))
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('')
  )
}

/** Amber outline color for a low-confidence scan sticker (section 9 rule 1's
 *  sole exception to "never use a sticker color for UI meaning") — matches
 *  the 2D editor's `.sticker-unsure`/`.sticker-box.is-unsure` amber
 *  exactly, so the 3D scan preview (PR: live 3D cube scan) agrees with it. */
export const LOW_CONFIDENCE_COLOR = '#ef9f27'

/** Stands in for a sticker's letter in a lesson picture: "ignore this one".
 *  Turns move it around like any other sticker. */
export const UNIMPORTANT = '.'
export const UNIMPORTANT_COLOR = '#4A4F59'
