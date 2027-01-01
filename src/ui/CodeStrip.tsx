import type { Move } from '../core/types'
import { explainCode } from './describeLayer'

/** The whole solution in standard cube codes, with the current one
 *  explained, so the codes can be learned along the way or ignored. */
export function CodeStrip({ moves, current }: { moves: readonly Move[]; current: number }) {
  const move = moves[current]
  const explanation = move && explainCode(move)
  return (
    <section className="code-strip" aria-label="Cube codes">
      <div className="chip-row">
        {moves.map((code, index) => (
          <span
            key={index}
            className={
              'chip' + (index === current ? ' is-current' : index < current ? ' is-done' : '')
            }
            aria-current={index === current ? 'step' : undefined}
          >
            {code}
          </span>
        ))}
      </div>
      {explanation && (
        <div className="code-explained">
          <b>{move}</b>
          <p>
            {explanation.letter}
            <br />
            {explanation.mark}
          </p>
        </div>
      )}
    </section>
  )
}
