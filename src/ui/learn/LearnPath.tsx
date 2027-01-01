import { LessonShell } from './LessonShell'

/** The rest of the beginner's method, not built yet. */
const LATER_STEPS = [
  'White corners',
  'Middle row',
  'Yellow cross',
  'Yellow edges',
  'Corners in place',
  'Twist the corners: solved!',
]

export interface LearnPathProps {
  hasMetCube: boolean
  hasMadeCross: boolean
  onMeetCube: () => void
  onWhiteCross: () => void
  onHome: () => void
}

/** Everything there is to learn, in order, with one obvious place to start. */
export function LearnPath({
  hasMetCube,
  hasMadeCross,
  onMeetCube,
  onWhiteCross,
  onHome,
}: LearnPathProps) {
  const rows = [
    {
      name: 'Meet your cube',
      number: '★',
      note: '5 tiny lessons',
      done: hasMetCube,
      open: onMeetCube,
    },
    {
      name: 'White cross',
      number: '1',
      note: 'Starts with a daisy',
      done: hasMadeCross,
      open: onWhiteCross,
    },
    ...LATER_STEPS.map((name, i) => ({
      name,
      number: String(i + 2),
      note: 'Coming soon',
      done: false,
      open: undefined,
    })),
  ]
  const next = rows.find((row) => row.open && !row.done)

  return (
    <LessonShell backLabel="Back to the start" onBack={onHome}>
      <h1>Learn to solve it yourself</h1>
      <ol className="learn-path">
        {rows.map(({ name, number, note, done, open }) => {
          const words = (
            <>
              <span className="learn-number" aria-hidden="true">
                {done ? '✓' : number}
              </span>
              <span>
                {name}
                <small>{done ? 'Done. Tap to do it again' : note}</small>
              </span>
            </>
          )
          return (
            <li key={name}>
              {open ? <button onClick={open}>{words}</button> : <div>{words}</div>}
            </li>
          )
        })}
      </ol>
      {next ? (
        <button className="btn-primary btn-done" onClick={next.open}>
          {next.name === 'Meet your cube' ? "Let's start" : `Next: ${next.name.toLowerCase()}`}
        </button>
      ) : (
        <p className="lesson-reply">That is everything so far. More steps are coming soon!</p>
      )}
    </LessonShell>
  )
}
