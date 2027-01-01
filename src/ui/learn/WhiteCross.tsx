import { useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { turnOver } from '../../core/turnOver'
import type { FaceletString } from '../../core/types'
import { CROSS_GOAL, DAISY_GOAL, buildCrossLesson } from './crossLesson'
import { FollowTurns } from './FollowTurns'
import { LessonCube } from './LessonCube'
import type { LessonCubeHandle } from './LessonCube'
import { LessonShell } from './LessonShell'

export interface WhiteCrossProps {
  /** The learner's cube, white on top; null until they have shown it. */
  cube: FaceletString | null
  onScanCube: () => void
  onEditColors: () => void
  onPractice: () => void
  onFinish: () => void
  onLeave: () => void
}

type Stage = 'turn-over' | 'daisy-goal' | 'daisy' | 'daisy-done' | 'cross' | 'cross-done'

function TurnItOver({
  cube,
  onNext,
  onBack,
}: {
  cube: FaceletString
  onNext: () => void
  onBack: () => void
}) {
  const cubeRef = useRef<LessonCubeHandle>(null)
  const [state, setState] = useState(cube)
  const isOver = state !== cube

  return (
    <LessonShell
      progress="Get ready"
      backLabel="Back to the path"
      onBack={onBack}
      picture={
        <LessonCube
          ref={cubeRef}
          state={state}
          description={`Your cube with ${isOver ? 'yellow' : 'white'} on top and green in front`}
        />
      }
    >
      <h1>Turn your cube over</h1>
      <p>Keep green facing you. Yellow goes on top, and stays on top.</p>
      <p className="lesson-reply" aria-live="polite">
        {isOver && 'Now yellow is on top.'}
      </p>
      {isOver ? (
        <>
          <button className="btn-primary btn-done" onClick={onNext}>
            Mine looks like this
          </button>
          <button className="btn-link" onClick={() => setState(cube)}>
            Start again with white on top
          </button>
        </>
      ) : (
        <button
          className="btn-primary btn-done"
          onClick={() => void cubeRef.current?.turnOver().then((next) => next && setState(next))}
        >
          Show me how
        </button>
      )}
    </LessonShell>
  )
}

/** Step 1: petals around the yellow middle, then down to make the cross. */
export function WhiteCross({
  cube,
  onScanCube,
  onEditColors,
  onPractice,
  onFinish,
  onLeave,
}: WhiteCrossProps) {
  const lesson = useMemo(() => cube && buildCrossLesson(cube), [cube])
  const [stage, setStage] = useState<Stage>('turn-over')

  /** A screen with a picture, a few words and one main button. */
  const page = (
    title: string,
    text: string,
    picture: FaceletString,
    description: string,
    button: string,
    onNext: () => void,
    extra?: ReactNode,
  ) => (
    <LessonShell
      progress="Step 1"
      backLabel="Back to the path"
      onBack={onLeave}
      picture={<LessonCube state={picture} description={description} />}
    >
      <h1>{title}</h1>
      <p>{text}</p>
      <button className="btn-primary btn-done lesson-next" onClick={onNext}>
        {button}
      </button>
      {extra}
    </LessonShell>
  )

  if (!cube || !lesson) {
    return page(
      'Make a white cross',
      'This is what we will make. Gray stickers do not matter yet. First, show us your cube.',
      CROSS_GOAL,
      'The goal: a white cross, with each edge matching the middle on its side',
      'Scan my cube',
      onScanCube,
      <>
        <button className="btn-secondary btn-second" onClick={onEditColors}>
          Enter colors by hand
        </button>
        <button className="btn-link" onClick={onPractice}>
          No cube? Try a practice one
        </button>
      </>,
    )
  }

  const { daisy, daisyDone, cross, crossDone } = lesson
  if (stage === 'turn-over') {
    const next = daisy.length > 0 ? 'daisy-goal' : cross.length > 0 ? 'daisy-done' : 'cross-done'
    return <TurnItOver cube={cube} onNext={() => setStage(next)} onBack={onLeave} />
  }
  if (stage === 'daisy-goal') {
    return page(
      'First, make a daisy',
      'A yellow middle with 4 white petals. Gray stickers do not matter yet.',
      DAISY_GOAL,
      'The goal: a yellow middle with four white stickers around it',
      'Make the daisy',
      () => setStage('daisy'),
    )
  }
  if (stage === 'daisy') {
    return (
      <FollowTurns
        frames={daisy}
        pieceName="Petal"
        onFinish={() => setStage('daisy-done')}
        onBack={() => setStage('daisy-goal')}
        onRescan={onScanCube}
      />
    )
  }
  if (stage === 'daisy-done') {
    return page(
      daisy.length > 0 ? 'You made a daisy!' : 'Your petals are ready!',
      'Now each petal goes down to the white side, next to its own color.',
      daisyDone,
      'Your cube now, with white petals around the yellow middle',
      'Next: white cross',
      () => setStage('cross'),
    )
  }
  if (stage === 'cross') {
    return (
      <FollowTurns
        frames={cross}
        pieceName="Petal"
        onFinish={() => setStage('cross-done')}
        onBack={() => setStage('daisy-done')}
        onRescan={onScanCube}
      />
    )
  }
  return page(
    daisy.length + cross.length > 0 ? 'You made the white cross!' : 'Your cross is already done!',
    'It is underneath. Tip your cube over to see it, like in the picture.',
    turnOver(crossDone),
    'Your cube from its white side, with the white cross',
    'Finish step 1',
    onFinish,
  )
}
