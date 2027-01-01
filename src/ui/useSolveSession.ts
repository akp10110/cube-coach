import { useCallback, useEffect, useRef, useState } from 'react'
import type { FaceletString, Move } from '../core/types'
import { SOLVED } from '../core/types'
import { KociembaSolver } from '../core/solvers/kociemba'
import { isSolved as isCubeStateSolved } from '../core/validate'
import { Animator } from '../render/animator'
import { CubeRenderer, DEMO_AT_REST } from '../render/CubeRenderer'
import type { DemoStep } from '../render/CubeRenderer'

/** Slow enough to see the picture catch up after "Done, next move". */
const FOLLOW_SPEED = 0.6

export interface SolveSessionApi {
  attachCanvas: (canvas: HTMLCanvasElement | null) => void
  solverReady: boolean
  isSolving: boolean
  solveError: string | null
  solverMoveCount: number | null
  solutionMoves: readonly Move[]
  /** Index into solutionMoves of the next move not yet done; -1 before a solve. */
  cursorInSolution: number
  currentMove: Move | null
  isSolved: boolean
  /** The cube was solved from the start, so there is nothing to do. */
  alreadySolved: boolean
  /** What the picture is showing: the cube now, or the turn being demoed. */
  demoStep: DemoStep
  canSolve: boolean
  onSolve: () => void
  /** The user made the current move on their cube: show the next one. */
  onDone: () => void
  /** Shows the current turn on the picture, once. */
  onShowTurn: () => void
  onGoBack: () => void
}

/**
 * Wires the pure engine (PR-01..05) to the 3D renderer + animator (PR-06/07)
 * behind one React hook, per PR-08. A single Animator/CubeRenderer pair lives
 * as long as the screen does, and `solutionStartCursor` marks where the
 * solution begins in the animator's queue.
 *
 * `initialState` is the validated cube to solve.
 */
export function useSolveSession(initialState: FaceletString = SOLVED): SolveSessionApi {
  const animatorRef = useRef<Animator | null>(null)
  const rendererRef = useRef<CubeRenderer | null>(null)
  const solverRef = useRef<KociembaSolver | null>(null)
  const solutionStartCursorRef = useRef<number | null>(null)
  const solutionMovesRef = useRef<readonly Move[]>([])

  const [solverReady, setSolverReady] = useState(false)
  const [isSolving, setIsSolving] = useState(false)
  const [solveError, setSolveError] = useState<string | null>(null)
  const [solutionMoves, setSolutionMoves] = useState<readonly Move[]>([])
  const [cursorInSolution, setCursorInSolution] = useState(-1)
  // The Animator starts life on `initialState` (SOLVED by default, D3).
  const [isCubeSolved, setIsCubeSolved] = useState(() => isCubeStateSolved(initialState))
  // Gates the celebration: without it, a fresh page load (solved, but the
  // user hasn't touched anything) would celebrate before they've done a thing.
  const [hasInteracted, setHasInteracted] = useState(false)
  const [demoStep, setDemoStep] = useState<DemoStep>(DEMO_AT_REST)

  const updateCueForIndex = useCallback((index: number) => {
    rendererRef.current?.setCue(solutionMovesRef.current[index] ?? null)
  }, [])

  const attachCanvas = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      rendererRef.current?.dispose()
      animatorRef.current = null
      rendererRef.current = null
      if (!canvas) return

      const renderer = new CubeRenderer(canvas)
      const animator = new Animator(renderer, initialState)
      rendererRef.current = renderer
      renderer.onDemoStep(setDemoStep)
      animator.setSpeed(FOLLOW_SPEED)
      animatorRef.current = animator

      animator.onMoveComplete((_move, cursor) => {
        setIsCubeSolved(isCubeStateSolved(animator.state))
        setHasInteracted(true)

        const start = solutionStartCursorRef.current
        if (start === null) return
        const index = cursor - start
        setCursorInSolution(index)
        updateCueForIndex(index)
      })
    },
    [initialState, updateCueForIndex],
  )

  useEffect(() => {
    const solver = new KociembaSolver()
    solverRef.current = solver
    let cancelled = false
    solver
      .init()
      .then(() => {
        if (!cancelled) setSolverReady(true)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSolveError(err instanceof Error ? err.message : 'Solver failed to start.')
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const onSolve = useCallback(() => {
    const animator = animatorRef.current
    const solver = solverRef.current
    if (!animator || !solver || isSolving || !solverReady) return

    setIsSolving(true)
    setSolveError(null)
    solver
      .solve(animator.state)
      .then((solution) => {
        solutionStartCursorRef.current = animator.cursor
        solutionMovesRef.current = solution.moves
        setSolutionMoves(solution.moves)
        setCursorInSolution(0)
        updateCueForIndex(0)
        animator.enqueue(solution.moves)
      })
      .catch((err: unknown) => {
        setSolveError(err instanceof Error ? err.message : 'Could not solve this cube.')
      })
      .finally(() => setIsSolving(false))
  }, [isSolving, solverReady, updateCueForIndex])

  const onDone = useCallback(() => {
    void animatorRef.current?.stepForward()
  }, [])

  const onShowTurn = useCallback(() => rendererRef.current?.playDemo(), [])

  const onGoBack = useCallback(() => {
    void animatorRef.current?.stepBack()
  }, [])

  // Arrow keys step through the moves, except inside a form control.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (
        target instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      ) {
        return
      }
      if (event.code === 'ArrowRight') {
        event.preventDefault()
        onDone()
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault()
        onGoBack()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onDone, onGoBack])

  const currentMove = solutionMoves[cursorInSolution] ?? null
  // Celebration-worthy "solved" requires the user to have done something —
  // otherwise the untouched cube on first load would celebrate immediately.
  const isSolved = isCubeSolved && hasInteracted

  return {
    attachCanvas,
    demoStep,
    alreadySolved: isCubeSolved && !hasInteracted,
    solverReady,
    isSolving,
    solveError,
    solverMoveCount: solutionMoves.length > 0 ? solutionMoves.length : null,
    solutionMoves,
    cursorInSolution,
    currentMove,
    isSolved,
    canSolve: solverReady && !isSolving && !isCubeSolved,
    onSolve,
    onDone,
    onShowTurn,
    onGoBack,
  }
}
