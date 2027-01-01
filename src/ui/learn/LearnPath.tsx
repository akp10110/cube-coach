import { LessonShell } from './LessonShell'

/** The beginner's method, one row of the path per step. */
const STEPS = [
  'White cross',
  'White corners',
  'Middle row',
  'Yellow cross',
  'Yellow edges',
  'Corners in place',
  'Twist the corners: solved!',
]

export interface LearnPathProps {
  hasMetCube: boolean
  onMeetCube: () => void
  onHome: () => void
}

/** Everything there is to learn, in order, with one obvious place to start. */
export function LearnPath({ hasMetCube, onMeetCube, onHome }: LearnPathProps) {
  return (
    <LessonShell backLabel="Back to the start" onBack={onHome}>
      <h1>Learn to solve it yourself</h1>
      <ol className="learn-path">
        <li className="is-open">
          <span className="learn-number" aria-hidden="true">
            {hasMetCube ? '✓' : '★'}
          </span>
          <span>
            Meet your cube
            <small>{hasMetCube ? 'Done' : '5 tiny lessons'}</small>
          </span>
        </li>
        {STEPS.map((step, i) => (
          <li key={step}>
            <span className="learn-number" aria-hidden="true">
              {i + 1}
            </span>
            <span>
              {step}
              <small>Coming soon</small>
            </span>
          </li>
        ))}
      </ol>
      <button className="btn-primary btn-done" onClick={onMeetCube}>
        {hasMetCube ? 'Meet your cube again' : "Let's start"}
      </button>
    </LessonShell>
  )
}
