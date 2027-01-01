import type { ReactNode } from 'react'

export interface LessonShellProps {
  /** Where the learner is, e.g. "2 of 5". */
  progress?: string
  picture?: ReactNode
  backLabel: string
  onBack: () => void
  /** Below everything else, for whoever wants it. */
  footer?: ReactNode
  children: ReactNode
}

/** The frame around every learning screen: picture, words, a way back. */
export function LessonShell({
  progress,
  picture,
  backLabel,
  onBack,
  footer,
  children,
}: LessonShellProps) {
  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            ◆
          </span>
          <span>CubeCoach</span>
        </div>
        {progress && <span className="pill">{progress}</span>}
      </header>
      <div className="solve-body">
        {picture && <div className="cube-stage">{picture}</div>}
        <div className="control-panel lesson-panel">
          {children}
          <button className="btn-link" onClick={onBack}>
            {backLabel}
          </button>
        </div>
      </div>
      {footer}
    </main>
  )
}
