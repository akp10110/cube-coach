import { useRef, useState } from 'react'
import { invertMove } from '../../core/moves'
import type { Face } from '../../core/types'
import { FACE_COLOR_NAMES, STICKER_COLORS } from '../../render/colors'
import { CodeStrip } from '../CodeStrip'
import { describeLayer } from '../describeLayer'
import type { LessonFrame } from './crossLesson'
import { LessonCube } from './LessonCube'
import type { LessonCubeHandle } from './LessonCube'
import { LessonShell } from './LessonShell'

export interface FollowTurnsProps {
  frames: readonly LessonFrame[]
  /** What each group of turns deals with, e.g. "Petal". */
  pieceName: string
  onFinish: () => void
  onBack: () => void
  onRescan: () => void
}

/** Turns made one at a time on the learner's own cube, each with its reason. */
export function FollowTurns({ frames, pieceName, onFinish, onBack, onRescan }: FollowTurnsProps) {
  const cubeRef = useRef<LessonCubeHandle>(null)
  const [at, setAt] = useState(0)
  const frame = frames[at]
  const { headline, arrow, twice, colorFace } = describeLayer(frame.move)
  // The cube is turned over, so a side's color comes from its own middle.
  const middle = (face: Face) => frame.state['URFDLB'.indexOf(face) * 9 + 4] as Face
  const top = middle('U')

  async function done() {
    if (!(await cubeRef.current?.turn(frame.move))) return
    if (at + 1 < frames.length) setAt(at + 1)
    else onFinish()
  }

  async function goBack() {
    if (at === 0) onBack()
    else if (await cubeRef.current?.turn(invertMove(frames[at - 1].move))) setAt(at - 1)
  }

  return (
    <LessonShell
      progress={`${pieceName} ${frame.piece} of 4`}
      picture={
        <LessonCube
          ref={cubeRef}
          state={frame.state}
          cue={frame.move}
          marks={frame.marks}
          description={`Your cube now. Next: ${headline}`}
        />
      }
      backLabel="Go back"
      onBack={() => void goBack()}
      footer={
        <>
          <CodeStrip moves={frame.moves} current={frame.at} />
          <button className="btn-link start-over" onClick={onRescan}>
            Start over with a new scan
          </button>
        </>
      }
    >
      <div className="instruction" aria-live="polite" aria-atomic="true">
        <p className="instruction-text">
          <span
            className="swatch"
            style={{ background: STICKER_COLORS[middle(colorFace)] }}
            aria-hidden="true"
          />
          {headline}{' '}
          <span className="instruction-arrow" aria-hidden="true">
            {arrow}
          </span>
        </p>
        {twice && (
          <span className="twice-badge">
            <b aria-hidden="true">×2</b> 2 times
          </span>
        )}
      </div>
      <p className="lesson-why">{frame.why}</p>
      <p className="hold-reminder">
        Keep <i style={{ background: STICKER_COLORS[top] }} aria-hidden="true" />
        <strong>{FACE_COLOR_NAMES[top]}</strong> on top,{' '}
        <i style={{ background: STICKER_COLORS.F }} aria-hidden="true" />
        <strong>green</strong> facing you
      </p>
      <button className="btn-primary btn-done" onClick={() => void done()}>
        Done, next turn
      </button>
    </LessonShell>
  )
}
