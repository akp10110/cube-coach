import { BufferAttribute, BufferGeometry } from 'three'

/**
 * Flat, thick strokes for the move arrow, in screen space. WebGL draws lines
 * one pixel wide whatever width is asked for, which is why the first arrow
 * was nearly invisible.
 */

export interface Point2 {
  x: number
  y: number
}

const DISC_SEGMENTS = 20

/** A stroked polyline with round joins and ends. Pieces overlap, so use an
 *  opaque material. `fill` also fills the (convex) shape the points make. */
function pushStroke(out: number[], points: readonly Point2[], width: number, fill = false): void {
  const half = width / 2
  const triangle = (a: Point2, b: Point2, c: Point2) =>
    out.push(a.x, a.y, 0, b.x, b.y, 0, c.x, c.y, 0)

  points.forEach((point, i) => {
    for (let s = 0; s < DISC_SEGMENTS; s++) {
      const from = (s / DISC_SEGMENTS) * Math.PI * 2
      const to = ((s + 1) / DISC_SEGMENTS) * Math.PI * 2
      triangle(
        point,
        { x: point.x + Math.cos(from) * half, y: point.y + Math.sin(from) * half },
        { x: point.x + Math.cos(to) * half, y: point.y + Math.sin(to) * half },
      )
    }
    const next = points[i + 1]
    if (!next) return
    const length = Math.hypot(next.x - point.x, next.y - point.y) || 1
    const nx = (-(next.y - point.y) / length) * half
    const ny = ((next.x - point.x) / length) * half
    const corners = [
      { x: point.x + nx, y: point.y + ny },
      { x: point.x - nx, y: point.y - ny },
      { x: next.x - nx, y: next.y - ny },
      { x: next.x + nx, y: next.y + ny },
    ]
    triangle(corners[0], corners[1], corners[2])
    triangle(corners[0], corners[2], corners[3])
  })
  if (fill)
    for (let i = 1; i + 1 < points.length; i++) triangle(points[0], points[i], points[i + 1])
}

export interface ArrowStyle {
  lineWidth: number
  headSize: number
  /** Width of the rounded border drawn around the head. */
  headBorder: number
}

/** One arrow along `points`, its head at the last one. */
export function buildArrow(points: readonly Point2[], style: ArrowStyle): BufferGeometry {
  const end = points[points.length - 1]
  const before = points[points.length - 2]
  const angle = Math.atan2(end.y - before.y, end.x - before.x)
  const r = style.headSize
  const place = (x: number, y: number): Point2 => ({
    x: end.x + x * Math.cos(angle) - y * Math.sin(angle),
    y: end.y + x * Math.sin(angle) + y * Math.cos(angle),
  })
  const tip = place(r * 0.75, 0)
  const left = place(-r * 0.6, r * 0.85)
  const right = place(-r * 0.6, -r * 0.85)

  const out: number[] = []
  // The line stops inside the head so its round end can't poke past the tip.
  pushStroke(out, [...points.slice(0, -1), place(-r * 0.7, 0)], style.lineWidth)
  pushStroke(out, [tip, left, right, tip], style.headBorder, true)
  return new BufferGeometry().setAttribute(
    'position',
    new BufferAttribute(new Float32Array(out), 3),
  )
}
