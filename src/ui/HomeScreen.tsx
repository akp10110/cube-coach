import { useEffect, useRef } from 'react'
import { applyMoves, parseMoves } from '../core/moves'
import { SOLVED } from '../core/types'
import { CubeRenderer } from '../render/CubeRenderer'

/** Any mixed cube will do for the picture; fixed so it never flickers. */
const MIXED = applyMoves(SOLVED, parseMoves("R U2 F' L D2 R' B U' L2 F"))

const STEPS = [
  {
    label: '1. Scan',
    icon: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  },
  { label: '2. Follow the arrows', icon: 'M5 19v-5a5 5 0 0 1 5-5h9M14 4l5 5-5 5' },
  { label: '3. Solved!', icon: 'M4 12.5l5.5 5.5L20 6.5' },
]

function Icon({ path }: { path: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}

export interface HomeScreenProps {
  onScanCube: () => void
  onEditColors: () => void
  onPractice: () => void
  onLearn: () => void
}

/** The start page: says what the app does and offers one obvious way in. */
export function HomeScreen({ onScanCube, onEditColors, onPractice, onLearn }: HomeScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!canvasRef.current) return undefined
    const renderer = new CubeRenderer(canvasRef.current)
    renderer.setState(MIXED)
    return () => renderer.dispose()
  }, [])

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            ◆
          </span>
          <span>CubeCoach</span>
        </div>
      </header>
      <div className="home-body">
        <div className="home-cube">
          <canvas ref={canvasRef} role="img" aria-label="A mixed-up cube" />
        </div>
        <div className="home-panel">
          <h1>Let&apos;s solve your cube!</h1>
          <p>Show us your cube, then follow the arrows.</p>
          <button className="btn-primary btn-done" onClick={onScanCube}>
            <Icon path={STEPS[0].icon} /> Scan my cube
          </button>
          <button className="btn-secondary btn-second" onClick={onEditColors}>
            Enter colors by hand
          </button>
          <button className="btn-secondary btn-second" onClick={onLearn}>
            Learn to solve it yourself
          </button>
          <ul className="home-steps">
            {STEPS.map(({ label, icon }) => (
              <li key={label}>
                <Icon path={icon} />
                {label}
              </li>
            ))}
          </ul>
          <button className="btn-link" onClick={onPractice}>
            No cube? Try a practice one
          </button>
        </div>
      </div>
    </main>
  )
}
