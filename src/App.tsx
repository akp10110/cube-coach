import { useState } from 'react'
import type { Face, FaceletString, FaceScan, ScanSession } from './core/types'
import { SOLVED } from './core/types'
import { applyMoves } from './core/moves'
import { randomScramble } from './core/scramble'
import { FACE_ORDER, facesToFaceletString, lowConfidencePositions } from './core/facelets'
import { LOW_CONFIDENCE_THRESHOLD } from './scan/colorDetect'
import { CAPTURE_ORDER } from './ui/scanInstructions'
import type { ReviewPhoto } from './ui/EditScreen'
import { EditScreen } from './ui/EditScreen'
import { HomeScreen } from './ui/HomeScreen'
import { LearnPath } from './ui/learn/LearnPath'
import { MeetYourCube } from './ui/learn/MeetYourCube'
import { WhiteCross } from './ui/learn/WhiteCross'
import { ScanScreen } from './ui/ScanScreen'
import { SolveScreen } from './ui/SolveScreen'
import { reviewToFaces } from './ui/reviewFaces'
import { useScanSession } from './ui/useScanSession'

type Screen = 'home' | 'solve' | 'edit' | 'scan' | 'review' | 'learn' | 'meet' | 'cross'

/** Resumes wherever a persisted scan left off (PR-15): mid-scan faces send
 *  the user back to scanning the rest; a full 6-face session goes straight
 *  to review. */
function initialScreen(session: ScanSession): Screen {
  const done = FACE_ORDER.filter((face) => session.faces[face]).length
  if (done === 0) return 'home'
  return done < 6 ? 'scan' : 'review'
}

function App() {
  const scanSession = useScanSession()
  const [screen, setScreen] = useState<Screen>(() => initialScreen(scanSession.session))
  // Memory only: photos are too big for sessionStorage, and nothing breaks
  // without them after a reload.
  const [photos, setPhotos] = useState<Partial<Record<Face, ReviewPhoto>>>({})
  const [solveState, setSolveState] = useState<FaceletString>(SOLVED)
  const [hasMetCube, setHasMetCube] = useState(false)
  const [hasMadeCross, setHasMadeCross] = useState(false)
  // The cube being learned on; also says what a scan is for.
  const [isLearning, setIsLearning] = useState(false)
  const [lessonCube, setLessonCube] = useState<FaceletString | null>(null)

  /** A checked cube goes to the lesson that asked for it, or gets solved. */
  function takeCube(state: FaceletString) {
    if (isLearning) {
      setLessonCube(state)
      setScreen('cross')
    } else {
      setSolveState(state)
      setScreen('solve')
    }
  }

  if (screen === 'scan') {
    const remaining = CAPTURE_ORDER.filter((face) => !scanSession.session.faces[face])
    return (
      <ScanScreen
        onEnterColorsManually={() => setScreen('edit')}
        captureOrder={remaining.length > 0 ? remaining : undefined}
        priorFaces={scanSession.session.faces}
        seedCentroids={scanSession.session.calibration}
        seedCalibrated={!!scanSession.session.calibration}
        onScanComplete={({ faces, photos: newPhotos, centroids, calibrated }) => {
          const taken = Object.entries(newPhotos).map(([face, url]) => [face, { url, turns: 0 }])
          setPhotos((prev) => ({ ...prev, ...Object.fromEntries(taken) }))
          scanSession.recordFaces(faces, calibrated ? centroids : undefined)
          setScreen('review')
        }}
      />
    )
  }

  if (screen === 'review') {
    const faces = scanSession.session.faces as Record<Face, FaceScan>
    return (
      <EditScreen
        initialState={facesToFaceletString(faces)}
        lowConfidencePositions={new Set(lowConfidencePositions(faces, LOW_CONFIDENCE_THRESHOLD))}
        photos={photos}
        onRescanFace={(face, state, unsure, turns) => {
          setPhotos((prev) =>
            Object.fromEntries(
              Object.entries(prev).map(([side, photo]) => [
                side,
                { ...photo, turns: photo.turns + turns[side as Face] },
              ]),
            ),
          )
          scanSession.recordFaces(reviewToFaces(state, unsure))
          scanSession.clearFace(face)
          setScreen('scan')
        }}
        onSolveThisCube={(state) => {
          scanSession.clearSession()
          setPhotos({})
          takeCube(state)
        }}
        doneLabel={isLearning ? 'Start the lesson' : undefined}
      />
    )
  }

  if (screen === 'edit') {
    return (
      <EditScreen
        onSolveThisCube={takeCube}
        doneLabel={isLearning ? 'Start the lesson' : undefined}
      />
    )
  }

  if (screen === 'learn') {
    return (
      <LearnPath
        hasMetCube={hasMetCube}
        hasMadeCross={hasMadeCross}
        onMeetCube={() => setScreen('meet')}
        onWhiteCross={() => {
          setLessonCube(null)
          setIsLearning(true)
          setScreen('cross')
        }}
        onHome={() => {
          setIsLearning(false)
          setScreen('home')
        }}
      />
    )
  }

  if (screen === 'meet') {
    return (
      <MeetYourCube
        onFinish={() => {
          setHasMetCube(true)
          setScreen('learn')
        }}
        onLeave={() => setScreen('learn')}
      />
    )
  }

  if (screen === 'cross') {
    return (
      <WhiteCross
        cube={lessonCube}
        onScanCube={() => setScreen('scan')}
        onEditColors={() => setScreen('edit')}
        onPractice={() => setLessonCube(applyMoves(SOLVED, randomScramble()))}
        onFinish={() => {
          setHasMadeCross(true)
          setScreen('learn')
        }}
        onLeave={() => setScreen('learn')}
      />
    )
  }

  if (screen === 'learn') {
    return (
      <LearnPath
        hasMetCube={hasMetCube}
        onMeetCube={() => setScreen('meet')}
        onHome={() => setScreen('home')}
      />
    )
  }

  if (screen === 'meet') {
    return (
      <MeetYourCube
        onFinish={() => {
          setHasMetCube(true)
          setScreen('learn')
        }}
        onLeave={() => setScreen('learn')}
      />
    )
  }

  if (screen === 'home') {
    return (
      <HomeScreen
        onScanCube={() => setScreen('scan')}
        onEditColors={() => setScreen('edit')}
        onPractice={() => {
          setSolveState(applyMoves(SOLVED, randomScramble()))
          setScreen('solve')
        }}
        onLearn={() => setScreen('learn')}
      />
    )
  }

  return (
    <SolveScreen
      initialState={solveState}
      onScanCube={() => setScreen('scan')}
      onHome={() => setScreen('home')}
    />
  )
}

export default App
