import { useEffect, useImperativeHandle, useRef } from 'react'
import type { Ref } from 'react'
import { applyMove } from '../../core/moves'
import type { Face, FaceletString, Move } from '../../core/types'
import { CubeRenderer } from '../../render/CubeRenderer'
import { stickerOnScreen } from '../../render/stickerOnScreen'

const TURN_MS = 700

export interface CubeMark {
  face: Face
  index: number
  /** A letter to point at the piece by; without one it is ringed. */
  label?: string
}

export interface LessonCubeHandle {
  /** Turns the picture. Ignored while a turn is still playing. */
  turn: (move: Move) => Promise<FaceletString | null>
}

export interface LessonCubeProps {
  ref?: Ref<LessonCubeHandle>
  state: FaceletString
  marks?: readonly CubeMark[]
  /** Says what the picture shows, for anyone who can't see it. */
  description: string
}

/** The app's 3D cube, held still, as the picture in a lesson. */
export function LessonCube({ ref, state, marks = [], description }: LessonCubeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<CubeRenderer | null>(null)
  const turningRef = useRef(false)

  useEffect(() => {
    if (!canvasRef.current) return undefined
    const renderer = new CubeRenderer(canvasRef.current)
    rendererRef.current = renderer
    return () => renderer.dispose()
  }, [])

  useEffect(() => rendererRef.current?.setState(state), [state])

  useImperativeHandle(
    ref,
    () => ({
      turn: async (move) => {
        if (!rendererRef.current || turningRef.current) return null
        turningRef.current = true
        const next = applyMove(state, move)
        await rendererRef.current.animateMove(move, next, TURN_MS)
        turningRef.current = false
        return next
      },
    }),
    [state],
  )

  return (
    <div className="cube-picture lesson-cube">
      <canvas ref={canvasRef} role="img" aria-label={description} />
      {marks.map(({ face, index, label }) => {
        const { x, y } = stickerOnScreen(face, index)
        return (
          <span
            key={`${face}${index}`}
            className={label ? 'cube-mark has-label' : 'cube-mark'}
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            aria-hidden="true"
          >
            {label}
          </span>
        )
      })}
    </div>
  )
}
