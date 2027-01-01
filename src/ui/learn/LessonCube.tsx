import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Ref } from 'react'
import { applyMove } from '../../core/moves'
import type { Face, FaceletString, Move } from '../../core/types'
import { turnOver } from '../../core/turnOver'
import { CubeRenderer, DEMO_AT_REST } from '../../render/CubeRenderer'
import type { DemoStep } from '../../render/CubeRenderer'
import { stickerOnScreen } from '../../render/stickerOnScreen'
import { DEMO_LABELS } from '../demoLabels'

const TURN_MS = 700
const TURN_OVER_MS = 1600

export interface CubeMark {
  face: Face
  index: number
  /** A letter to point at the piece by; without one it is ringed. */
  label?: string
}

export interface LessonCubeHandle {
  /** Turns the picture. Ignored while a turn is still playing. */
  turn: (move: Move) => Promise<FaceletString | null>
  /** Turns the whole cube over. Ignored like `turn`. */
  turnOver: () => Promise<FaceletString | null>
}

export interface LessonCubeProps {
  ref?: Ref<LessonCubeHandle>
  state: FaceletString
  marks?: readonly CubeMark[]
  /** The turn to make next: shown by an arrow, and played on request. */
  cue?: Move
  /** Says what the picture shows, for anyone who can't see it. */
  description: string
}

/** The app's 3D cube, held still, as the picture in a lesson. */
export function LessonCube({ ref, state, marks = [], cue, description }: LessonCubeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<CubeRenderer | null>(null)
  const turningRef = useRef(false)
  const [isTurning, setIsTurning] = useState(false)
  const [demo, setDemo] = useState<DemoStep>(DEMO_AT_REST)

  useEffect(() => {
    if (!canvasRef.current) return undefined
    const renderer = new CubeRenderer(canvasRef.current)
    rendererRef.current = renderer
    renderer.onDemoStep(setDemo)
    return () => renderer.dispose()
  }, [])

  useEffect(() => {
    rendererRef.current?.setState(state)
    rendererRef.current?.setCue(cue ?? null)
  }, [state, cue])

  useImperativeHandle(ref, () => {
    const play = async (
      next: FaceletString,
      show: (renderer: CubeRenderer) => Promise<void>,
    ): Promise<FaceletString | null> => {
      if (!rendererRef.current || turningRef.current) return null
      turningRef.current = true
      setIsTurning(true)
      await show(rendererRef.current)
      turningRef.current = false
      setIsTurning(false)
      return next
    }
    return {
      turn: (move) => {
        const next = applyMove(state, move)
        const ms = move.endsWith('2') ? 2 * TURN_MS : TURN_MS
        return play(next, (renderer) => renderer.animateMove(move, next, ms))
      },
      turnOver: () => {
        const next = turnOver(state)
        return play(next, (renderer) => renderer.turnOver(next, TURN_OVER_MS))
      },
    }
  }, [state])

  // A mark belongs to the cube as it is now, not to one that is turning.
  const shownMarks = isTurning || demo.phase !== 'before' ? [] : marks

  return (
    <>
      <div className="cube-picture lesson-cube">
        <canvas ref={canvasRef} role="img" aria-label={description} />
        {shownMarks.map(({ face, index, label }) => {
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
        {cue?.endsWith('2') && (
          <span className="turn-count" aria-hidden="true">
            {demo.count || '×2'}
          </span>
        )}
      </div>
      {cue && (
        <>
          <p className="cube-label" aria-live="polite">
            {DEMO_LABELS[demo.phase]}
          </p>
          <button className="btn-show" onClick={() => rendererRef.current?.playDemo()}>
            <span aria-hidden="true">▶</span> Show me the turn
          </button>
        </>
      )}
    </>
  )
}
