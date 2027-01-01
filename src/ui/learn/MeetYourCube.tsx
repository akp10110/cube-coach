import { useRef, useState } from 'react'
import type { Move } from '../../core/types'
import { LessonCube } from './LessonCube'
import type { LessonCubeHandle } from './LessonCube'
import { LessonShell } from './LessonShell'
import { MEET_LESSONS } from './meetLessons'
import type { Answer, MeetLesson } from './meetLessons'

interface LessonProps {
  lesson: MeetLesson
  number: number
  onNext: () => void
  onBack: () => void
}

function Lesson({ lesson, number, onNext, onBack }: LessonProps) {
  const cubeRef = useRef<LessonCubeHandle>(null)
  const [state, setState] = useState(lesson.state)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [tried, setTried] = useState<ReadonlySet<Move>>(new Set())
  const { question, tryTurns } = lesson
  const isLast = number === MEET_LESSONS.length
  const triedAll = !!tryTurns && tried.size === tryTurns.length

  async function tryTurn(move: Move) {
    const next = await cubeRef.current?.turn(move)
    if (!next) return
    setState(next)
    setTried((before) => new Set(before).add(move))
  }

  const reply = answer
    ? answer.reply
    : triedAll
      ? 'You know your cube!'
      : tried.size > 0
        ? 'Did the middles move? No!'
        : ''
  const canGoOn = question ? !!answer?.right : tryTurns ? triedAll : true

  return (
    <LessonShell
      progress={`${number} of ${MEET_LESSONS.length}`}
      picture={
        <LessonCube
          ref={cubeRef}
          state={state}
          marks={lesson.marks}
          description={lesson.description}
        />
      }
      backLabel={number === 1 ? 'Back to the path' : 'Back'}
      onBack={onBack}
    >
      <h1>{lesson.title}</h1>
      <p>{lesson.text}</p>
      {question && <p className="lesson-question">{question.text}</p>}
      {question && !answer?.right && (
        <div className="lesson-answers">
          {question.answers.map((option) => (
            <button
              key={option.text}
              className="btn-secondary btn-second"
              onClick={() => setAnswer(option)}
            >
              {option.text}
            </button>
          ))}
        </div>
      )}
      {tryTurns?.map(({ text, move }) => (
        <button key={move} className="btn-secondary btn-second" onClick={() => void tryTurn(move)}>
          {tried.has(move) && '✓ '}
          {text}
        </button>
      ))}
      <p className="lesson-reply" aria-live="polite">
        {reply}
      </p>
      {canGoOn && (
        <button className="btn-primary btn-done" onClick={onNext}>
          {isLast ? 'All done!' : !question && !tryTurns ? 'Mine looks like this' : 'Next'}
        </button>
      )}
    </LessonShell>
  )
}

export interface MeetYourCubeProps {
  onFinish: () => void
  onLeave: () => void
}

/** Five tiny lessons on what a cube is made of, before any solving. */
export function MeetYourCube({ onFinish, onLeave }: MeetYourCubeProps) {
  const [at, setAt] = useState(0)
  return (
    <Lesson
      key={at}
      lesson={MEET_LESSONS[at]}
      number={at + 1}
      onNext={() => (at + 1 < MEET_LESSONS.length ? setAt(at + 1) : onFinish())}
      onBack={() => (at > 0 ? setAt(at - 1) : onLeave())}
    />
  )
}
