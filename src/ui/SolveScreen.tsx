import type { FaceletString } from '../core/types'
import { STICKER_COLORS } from '../render/colors'
import { CodeStrip } from './CodeStrip'
import { describeLayer } from './describeLayer'
import { useSolveSession } from './useSolveSession'

export interface SolveScreenProps {
  /** Cube state to start the session from (PR-10 hand-off from the manual
   *  editor); defaults to SOLVED inside `useSolveSession`. */
  initialState?: FaceletString
  /** Present when the app can navigate to the manual editor (PR-10). */
  onEditColors?: () => void
  /** Present when the app can navigate to the camera scan screen (PR-12). */
  onScanCube?: () => void
}

/** The solve screen. While a solution is being followed it shows only what
 *  the next turn needs: the cube, one instruction and one button (made for
 *  a 7-year-old, tasks.md section 9 rule 9). Scramble and Solve appear only
 *  when there is no solution to follow, so a stray tap can't lose it. */
export function SolveScreen({ initialState, onEditColors, onScanCube }: SolveScreenProps) {
  const {
    attachCanvas,
    demoCount,
    solverReady,
    isScrambling,
    isSolving,
    solveError,
    solverMoveCount,
    solutionMoves,
    cursorInSolution,
    currentMove,
    isSolved,
    canScramble,
    canSolve,
    onScramble,
    onSolve,
    onDone,
    onGoBack,
  } = useSolveSession(initialState)

  const description = currentMove ? describeLayer(currentMove) : null
  const total = solutionMoves.length

  const pillText = isScrambling
    ? 'Scrambling…'
    : isSolving
      ? 'Solving…'
      : currentMove
        ? `Move ${cursorInSolution + 1} of ${total}`
        : solverMoveCount !== null && isSolved
          ? `Solved in ${solverMoveCount} moves`
          : solverReady
            ? 'Ready'
            : 'Preparing solver…'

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
                {demoCount || '×2'}
              </span>
            )}
          </div>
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
                    : canSolve
                      ? 'Your cube is ready. Tap Solve.'
                      : 'Scan your cube, or tap Scramble to try one.'}
                </p>
              </div>

              <div className="actions">
                <button className="btn-secondary" onClick={onScramble} disabled={!canScramble}>
                  Scramble
                </button>
                <button className="btn-primary" onClick={onSolve} disabled={!canSolve}>
                  Solve
                </button>
              </div>

              {!solverReady && !solveError && <p className="hint">Preparing solver…</p>}
              {solveError && <p className="solve-error">{solveError}</p>}
            </>
          )}

          {!description && onScanCube && (
            <button className="btn-link" onClick={onScanCube}>
              Scan my cube
            </button>
          )}
          {!description && onEditColors && (
            <button className="btn-link" onClick={onEditColors}>
              Enter colors manually
            </button>
          )}
        </div>
      </div>

      {description && (
        <>
          <CodeStrip moves={solutionMoves} current={cursorInSolution} />
          {onScanCube && (
            <button className="btn-link start-over" onClick={onScanCube}>
              Start over with a new scan
            </button>
          )}
        </>
      )}
    </main>
  )
}
