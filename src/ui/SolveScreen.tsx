import type { FaceletString } from '../core/types'
import { STICKER_COLORS } from '../render/colors'
import { CodeStrip } from './CodeStrip'
import { describeLayer } from './describeLayer'
import { useSolveSession } from './useSolveSession'

export interface SolveScreenProps {
  /** The cube to solve: scanned, entered by hand, or a practice one. */
  initialState: FaceletString
  onScanCube: () => void
  onHome: () => void
}

const DEMO_LABELS = {
  before: 'Your cube should look like this now',
  turning: 'Watch the turn',
  after: 'After the turn',
}

/** The solve screen. While a solution is being followed it shows only what
 *  the next turn needs: the cube, one instruction and one button (made for
 *  a 7-year-old, tasks.md section 9 rule 9). */
export function SolveScreen({ initialState, onScanCube, onHome }: SolveScreenProps) {
  const {
    attachCanvas,
    demoStep,
    alreadySolved,
    solverReady,
    isSolving,
    solveError,
    solverMoveCount,
    solutionMoves,
    cursorInSolution,
    currentMove,
    isSolved,
    canSolve,
    onSolve,
    onDone,
    onShowTurn,
    onGoBack,
  } = useSolveSession(initialState)

  const description = currentMove ? describeLayer(currentMove) : null
  const total = solutionMoves.length

  const pillText = isSolving
    ? 'Solving…'
    : currentMove
      ? `Move ${cursorInSolution + 1} of ${total}`
      : isSolved && solverMoveCount !== null
        ? `Solved in ${solverMoveCount} moves`
        : 'Ready'

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            ◆
          </span>
          <span>CubeCoach</span>
        </div>
        <span className="pill">{pillText}</span>
      </header>

      <div className="solve-body">
        <div className="cube-stage">
          <div className="cube-picture">
            <canvas ref={attachCanvas} />
            {description?.twice && (
              <span className="turn-count" aria-hidden="true">
                {demoStep.count || '×2'}
              </span>
            )}
          </div>
          {description && (
            <>
              <p className="cube-label" aria-live="polite">
                {DEMO_LABELS[demoStep.phase]}
              </p>
              <button className="btn-show" onClick={onShowTurn}>
                <span aria-hidden="true">▶</span> Show me the turn
              </button>
            </>
          )}
        </div>

        <div className="control-panel">
          {description ? (
            <>
              <div className="progress-bar">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${((cursorInSolution + 1) / total) * 100}%` }}
                />
              </div>

              <div className="instruction" aria-live="polite" aria-atomic="true">
                <p className="instruction-text">
                  <span
                    className="swatch"
                    style={{ background: STICKER_COLORS[description.colorFace] }}
                    aria-hidden="true"
                  />
                  {description.headline}{' '}
                  <span className="instruction-arrow" aria-hidden="true">
                    {description.arrow}
                  </span>
                </p>
                {description.twice && (
                  <span className="twice-badge">
                    <b aria-hidden="true">×2</b> 2 times
                  </span>
                )}
              </div>

              <p className="hold-reminder">
                Keep <i style={{ background: STICKER_COLORS.U }} aria-hidden="true" />
                <strong>white</strong> on top,{' '}
                <i style={{ background: STICKER_COLORS.F }} aria-hidden="true" />
                <strong>green</strong> facing you
              </p>

              <button className="btn-primary btn-done" onClick={onDone}>
                Done, next move
              </button>
              {cursorInSolution > 0 && (
                <button className="btn-link" onClick={onGoBack}>
                  Go back
                </button>
              )}
            </>
          ) : (
            <>
              <div className={'move-card move-card-empty' + (isSolved ? ' is-celebrating' : '')}>
                {isSolved && (
                  <span className="confetti" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                )}
                <p>
                  {isSolved
                    ? 'You solved it!'
                    : alreadySolved
                      ? 'This cube is already solved!'
                      : 'Your cube is ready.'}
                </p>
              </div>

              {isSolved || alreadySolved ? (
                <button className="btn-primary btn-done" onClick={onScanCube}>
                  Scan another cube
                </button>
              ) : (
                <button className="btn-primary btn-done" onClick={onSolve} disabled={!canSolve}>
                  {solverReady || solveError ? 'Solve' : 'Getting ready…'}
                </button>
              )}
              {solveError && <p className="solve-error">{solveError}</p>}
              <button className="btn-link" onClick={onHome}>
                Back to the start
              </button>
            </>
          )}
        </div>
      </div>

      {description && (
        <>
          <CodeStrip moves={solutionMoves} current={cursorInSolution} />
          <button className="btn-link start-over" onClick={onScanCube}>
            Start over with a new scan
          </button>
        </>
      )}
    </main>
  )
}
