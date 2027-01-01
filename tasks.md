# CubeCoach — Rubik's Cube Scan & Solve Web App

**Document owner:** Senior Architect (Claude Fable 5)
**Executors:** Claude Code sessions (Opus / Sonnet)
**Delivery manager:** Ani — approves checkpoints, merges PRs
**Status convention:** Update the checkbox on each PR as it lands. Never start a PR whose dependencies are unmerged.

---

## 1. Product summary

A browser-based web app that:

1. **Scans** a real 3×3 Rubik's cube via the device camera (6 faces, guided flow), with manual color entry as a fallback.
2. **Validates** the scanned state (color counts, centers, physical solvability).
3. **Solves** it two ways, user's choice:
   - **Quick Solve** — Kociemba two-phase (~20 moves) via the `cubejs` npm library.
   - **Learn Mode** — beginner layer-by-layer method (~100+ moves) via a custom solver, with named stages and one-line teaching explanations.
4. **Guides** the user through the solution on an animated 3D cube (Three.js): one move at a time, play/pause/next/prev, rotation cues on the turning face.
5. **Re-checks** periodically: after each batch of moves (Quick Solve: every ~12 moves; Learn Mode: at stage boundaries), the user re-scans their cube. If it matches the expected state, continue; if it drifted, silently re-solve from the actual state and resume.

Target devices: mobile (rear camera) and desktop (webcam), equally. Deployment: static hosting over HTTPS (camera APIs require it).

---

## 2. Architect's decisions — DO NOT RELITIGATE

These were made deliberately. A Claude Code session may not change them. If one appears genuinely broken during implementation, stop and write up the problem for the delivery manager instead of working around it.

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | **Vite + React 19 + TypeScript (strict)** | TS contracts keep multi-session work consistent; Vite for fast dev + static build. |
| D2 | **All cube logic lives in `src/core/` as pure TS — zero DOM, zero React, zero Three.js imports** | Makes solvers/validation unit-testable and reusable. CI enforces via lint rule. |
| D3 | **Canonical state = 54-char facelet string, URFDLB face order** (cubejs convention: solved = `UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB`) | One representation everywhere. Renderer and scanners convert at the edges. |
| D4 | **Quick Solve = `cubejs` npm package, wrapped in an adapter and run in a Web Worker** | Battle-tested Kociemba impl; table init takes seconds, must not block UI. |
| D5 | **Learn Mode = custom layer-by-layer solver in `src/core/solvers/lbl/`** | No good off-the-shelf JS beginner-method solver; we need named stages for teaching. |
| D6 | **Three.js (plain, no react-three-fiber) encapsulated in a `CubeRenderer` class; React talks to it through a thin hook** | Imperative animation queue is simpler and testable without React render cycles. |
| D7 | **Color detection = canvas pixel sampling → HSV → nearest-centroid classification anchored on the 6 scanned center stickers. No OpenCV/ML.** | 3×3 grid at a known screen position doesn't need CV; centers give per-cube/per-lighting calibration for free. |
| D8 | **No backend. No accounts. No analytics. State in memory (+ `sessionStorage` for scan-in-progress only).** | Static deploy, zero credentials — project constraint. |
| D9 | **Testing: Vitest for `src/core/` (mandatory, CI-gated). Playwright smoke test added in Phase 8 only.** | Logic bugs are the real risk; e2e early would slow every PR. |
| D10 | **Deploy: GitHub Pages via Actions on every merge to `main`** | Free HTTPS (needed for camera), demo always current for checkpoints. |
| D11 | **Move notation: standard Singmaster, outer turns only: `U D L R F B`, each with `'` and `2` variants (18 moves). No slice/wide/rotation moves in v1.** | Keeps the move engine, LBL solver, and animation cues simple. |

> **D1 amended 2026-12-23 (delivery manager):** the project was scaffolded on React 19 in PR-00 and has never run on React 18; D1 now records what is actually in use. No other decision changed.

---

## 3. Repository layout

```
cubecoach/
├── tasks.md                  # this file — source of truth
├── CLAUDE.md                 # working conventions for Claude Code (created in PR-00)
├── .github/workflows/ci.yml  # lint + typecheck + test on PRs; deploy on main
├── index.html
├── src/
│   ├── core/                 # PURE TS ONLY (see D2)
│   │   ├── types.ts          # shared contracts (section 4) — the ONE file every PR respects
│   │   ├── facelets.ts       # facelet string helpers, face/sticker indexing
│   │   ├── moves.ts          # move engine: apply/invert/parse/format
│   │   ├── scramble.ts       # random scramble generation
│   │   ├── validate.ts       # color counts, centers, piece + parity checks
│   │   └── solvers/
│   │       ├── kociemba.ts   # cubejs adapter (worker messaging on the UI side)
│   │       └── lbl/          # layer-by-layer: one file per stage + orchestrator
│   ├── workers/
│   │   └── kociemba.worker.ts
│   ├── render/
│   │   ├── CubeRenderer.ts   # three.js scene, 27 cubelets, sticker materials
│   │   └── animator.ts       # move queue, tweened quarter-turns, callbacks
│   ├── scan/
│   │   ├── camera.ts         # getUserMedia wrapper, device selection
│   │   ├── colorDetect.ts    # sampling + HSV + classification
│   │   └── calibrate.ts      # center-anchored centroid calibration
│   ├── ui/                   # React components, routing, app state
│   └── main.tsx
└── tests/                    # mirrors src/core structure
```

---

## 4. Contracts (copy into `src/core/types.ts` in PR-01, then treat as frozen)

Changing anything here requires delivery-manager sign-off. Extending (new types) is fine; mutating existing shapes is not.

```ts
/** The six faces, in canonical URFDLB order. Also used as color identity:
 *  a facelet's letter = the face whose CENTER shares its color. */
export type Face = 'U' | 'R' | 'F' | 'D' | 'L' | 'B';

/** 54-char string, faces in URFDLB order, stickers in row-major order per
 *  face (1..9 reading top-left → bottom-right when the face is viewed
 *  head-on with standard orientation). Matches cubejs. */
export type FaceletString = string;

export const SOLVED: FaceletString =
  'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

export type Move =
  | 'U' | "U'" | 'U2' | 'D' | "D'" | 'D2'
  | 'L' | "L'" | 'L2' | 'R' | "R'" | 'R2'
  | 'F' | "F'" | 'F2' | 'B' | "B'" | 'B2';

export interface Solution {
  moves: Move[];
  /** Present for LBL; absent/empty for Kociemba. Phases partition `moves`
   *  in order: concat(phases[i].moves) === moves. */
  phases?: SolutionPhase[];
}

export interface SolutionPhase {
  id: 'white-cross' | 'white-corners' | 'middle-edges'
    | 'yellow-cross' | 'yellow-edges' | 'corner-position' | 'corner-orient';
  title: string;        // e.g. "Build the white cross"
  teaching: string;     // one or two sentences, plain language
  moves: Move[];
}

export interface Solver {
  readonly id: 'kociemba' | 'lbl';
  /** Must be called once before solve(); may take seconds (table init). */
  init(): Promise<void>;
  /** Rejects with ValidationError if state is unsolvable. */
  solve(state: FaceletString): Promise<Solution>;
}

export type ValidationIssue =
  | { kind: 'bad-length' }
  | { kind: 'bad-color-count'; face: Face; count: number }   // must be 9
  | { kind: 'bad-centers' }                                   // centers not a permutation of URFDLB
  | { kind: 'invalid-piece'; detail: string }                 // impossible sticker combo on a piece
  | { kind: 'edge-orientation' }                              // flipped edge
  | { kind: 'corner-orientation' }                            // twisted corner
  | { kind: 'permutation-parity' };                           // two pieces swapped

export interface ValidationResult { ok: boolean; issues: ValidationIssue[]; }

/** One scanned face. `colors[4]` is the center and defines which Face this is. */
export interface FaceScan {
  colors: Face[];        // length 9, row-major, in camera orientation
  confidence: number[];  // length 9, 0..1 per sticker
}

export interface ScanSession {
  faces: Partial<Record<Face, FaceScan>>;
  /** HSV centroids measured from the six centers; set once all centers seen. */
  calibration?: Record<Face, { h: number; s: number; v: number }>;
}

/** App-level solve session used by the guided flow + checkpoint loop. */
export interface SolveSession {
  initial: FaceletString;
  solverId: Solver['id'];
  solution: Solution;
  /** Index into solution.moves of the next move the USER has not yet done. */
  cursor: number;
  /** expectedState = initial with moves[0..cursor) applied. Recompute, don't store. */
}
```

**Pure-function surface of `src/core/` (signatures fixed):**

```ts
// facelets.ts
export function faceletAt(s: FaceletString, face: Face, index: number): Face;
export function faceOf(s: FaceletString, face: Face): Face[];        // 9 stickers

// moves.ts
export function applyMove(s: FaceletString, m: Move): FaceletString;
export function applyMoves(s: FaceletString, ms: Move[]): FaceletString;
export function invertMove(m: Move): Move;
export function invertMoves(ms: Move[]): Move[];                     // reversed + inverted
export function parseMoves(notation: string): Move[];                // throws on garbage
export function formatMoves(ms: Move[]): string;

// scramble.ts
export function randomScramble(length?: number): Move[];  // default 25; no move on same
                                                          // face twice in a row, no
                                                          // trivial A A' pairs

// validate.ts
export function validate(s: FaceletString): ValidationResult;
export function isSolved(s: FaceletString): boolean;
```

---

## 5. Working conventions (mirrored in CLAUDE.md)

- **Branches:** `feat/pr-NN-short-name` (e.g. `feat/pr-03-move-engine`). One PR per task below.
- **PR size:** target < 400 lines of diff (excluding lockfiles/snapshots). If a task grows past that, stop and split — tell the delivery manager.
- **Commits:** conventional commits (`feat:`, `fix:`, `test:`, `chore:`, `docs:`).
- **Every PR must:** pass CI (lint, typecheck, tests), include tests for any `src/core/` change, update the checkbox for its task in this file, and note any deviation from spec in the PR description.
- **Scope discipline:** each task lists *Out of scope* items. Do not implement them early, even if convenient. Half-built future features make later PRs ambiguous.
- **When stuck or when the spec seems wrong:** do NOT improvise around a locked decision (section 2) or a contract (section 4). Write a short `BLOCKED:` note in the PR and stop.
- **Suggested model per task:** `[S]` = Sonnet is fine (well-specified, mechanical). `[O]` = prefer Opus (algorithmic subtlety, easy to get quietly wrong). The delivery manager decides; these are the architect's recommendations.

---

## 6. Task breakdown

### Phase 0 — Repository scaffold

#### ☑ PR-00 `[S]` Project scaffold, CI, CLAUDE.md
- **Scope:** Vite + React + TS strict scaffold named `cubecoach`. ESLint + Prettier. Vitest wired. GitHub Actions: on PR → lint, typecheck, test; on merge to `main` → build + deploy to GitHub Pages (set Vite `base` correctly for Pages). `CLAUDE.md` containing: the conventions from section 5, the locked decisions table from section 2, and the sentence "src/core must never import from react, three, or the DOM."
- **Also:** ESLint `no-restricted-imports` rule scoped to `src/core/**` banning `react`, `three`, and DOM-touching modules.
- **Acceptance:** empty app deploys to Pages over HTTPS; CI green; `npm test` runs one placeholder test.
- **Out of scope:** any cube logic, any UI beyond a placeholder page.

### Phase 1 — Core cube engine (pure TS)

#### ☑ PR-01 `[S]` Contracts + facelet helpers
- **Scope:** `src/core/types.ts` copied verbatim from section 4. `facelets.ts` with the two helpers. Constant tables mapping (face, index) → position 0..53.
- **Tests:** solved-state lookups; round-trip face extraction.
- **Depends:** PR-00.

#### ☑ PR-02 `[O]` Move engine
- **Scope:** `moves.ts`. Implement `applyMove` as permutation tables: for each of the 18 moves, a precomputed array `perm[54]` where `next[i] = prev[perm[i]]`. Derive the 6 quarter-turn base permutations by hand ONCE (documented with an ASCII diagram of the affected stickers in a code comment); build `'` as 3× and `2` as 2× application. `invertMove/s`, `parseMoves`, `formatMoves`.
- **Tests (mandatory, this is the foundation everything trusts):**
  - `applyMove(SOLVED, m)` then inverse returns SOLVED, for all 18 moves.
  - Any move applied 4× (quarter) / 2× (half) returns input, for random states.
  - Known sequence check: the superflip `U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2` applied to SOLVED yields a state where every center matches its face and every edge is flipped (assert at least: state ≠ SOLVED, all centers correct, applying the sequence's inverse restores SOLVED).
  - `parseMoves(formatMoves(x))` round-trips.
- **Depends:** PR-01.

#### ☑ PR-03 `[S]` Scramble generator + isSolved
- **Scope:** `scramble.ts`, `isSolved`. Constraints per the contract comment (no same-face repeats, no immediate inverse; also forbid same-axis triples like `L R L`).
- **Tests:** 500 random scrambles satisfy constraints; scrambled ≠ solved; applying `invertMoves(scramble)` restores SOLVED.
- **Depends:** PR-02.

#### ☑ PR-04 `[O]` Validation
- **Scope:** `validate.ts` implementing every `ValidationIssue` kind: length, per-color counts, center permutation, piece validity (each of the 12 edge cubies and 8 corner cubies must carry a legal, distinct color combination — e.g. no edge with two opposite colors, no duplicate pieces), edge-orientation sum even, corner-orientation sum ≡ 0 (mod 3), permutation parity (edge permutation parity must equal corner permutation parity).
- **Design note:** build an internal cubie-level decomposition (facelets → 12 edges + 8 corners with orientation). Export it from an internal module — the LBL solver (Phase 6) will reuse it. Keep it out of `types.ts`.
- **Tests:** SOLVED validates ok; each issue kind has a constructed fixture that triggers it and ONLY it where possible; every random scramble of SOLVED validates ok (1,000 cases); single twisted corner / flipped edge / swapped pair fixtures fail with the right issue.
- **Depends:** PR-02.

#### ☑ PR-05 `[S]` Kociemba adapter + worker
- **Scope:** `npm i cubejs`. `src/workers/kociemba.worker.ts` hosting init + solve; `solvers/kociemba.ts` implementing the `Solver` interface over `postMessage`. Read the cubejs README first and adapt to its actual API (`Cube.initSolver()`, `Cube.fromString(...)`, `.solve()` — verify names, do not guess). Solver output string → `parseMoves`. Reject before solving if `validate()` fails.
- **Tests:** (node worker not required — test the adapter's pure parts + an integration test calling cubejs directly, not through the worker) — for 25 random scrambles: solve, apply solution, assert `isSolved`. Assert solution length ≤ 23.
- **Depends:** PR-03, PR-04.

**— At this point the engine is provably correct. Everything visual builds on top. —**

### Phase 2 — 3D cube rendering & animation

#### ☑ PR-06 `[S]` Static 3D cube from state
- **Scope:** `render/CubeRenderer.ts` — Three.js scene: 27 cubelets (rounded-ish box geometry fine), sticker colors as materials per facelet. Public API: `constructor(canvas)`, `setState(facelets: FaceletString)`, `dispose()`. Orbit-style drag to rotate the whole cube view (implement simple pointer-drag rotation of a group; do NOT depend on `OrbitControls` — implement ~30 lines of drag math instead, mobile-friendly). Colors: U white, D yellow, F green, B blue, R red, L orange; make this a single exported color map so the scan UI reuses it.
- **Acceptance:** a `/dev` route (dev-only) renders SOLVED and a hardcoded scrambled state correctly. Manually verify sticker orientation against a real cube photo: this is the #1 place a silent mapping bug enters. Add a unit test for the (face,index) → cubelet/face mapping table itself.
- **Out of scope:** animation.
- **Depends:** PR-05 (state utilities only), PR-00.

#### ☑ PR-07 `[O]` Move animation queue
- **Scope:** `render/animator.ts`. API: `enqueue(moves: Move[])`, `play()`, `pause()`, `stepForward()`, `stepBack()`, `setSpeed(multiplier)`, `onMoveComplete(cb)`, `onQueueEmpty(cb)`. Implementation: to animate a move, attach the 9 affected cubelets to a temporary pivot group, tween pivot rotation ±90°/180° (ease-in-out, 300ms base), then bake: detach, snap cubelet positions/rotations to the grid, and call `setState` with the post-move facelets (from `applyMove`) to eliminate float drift. `stepBack` animates the inverse move and moves the cursor back.
- **Hard requirement:** after ANY sequence of play/pause/step operations, the rendered cube must exactly equal `applyMoves(initial, movesDone)`. The bake-to-facelets step guarantees this — do not skip it.
- **Tests:** animator's queue/cursor logic extracted pure and unit-tested (which move plays next after arbitrary step/pause sequences). Visual correctness verified on the `/dev` route with a scripted demo button ("scramble 5 moves slowly").
- **Depends:** PR-06, PR-02.

### Phase 3 — Milestone 1: scramble → solve → guided playback

#### ☑ PR-08 `[S]` App shell + solve screen UI (follow mode + watch mode)
- **Scope:** Real app layout per `design-mocks.html` screen 2. Header, cube stage, control panel. "Scramble" button (animates a random 25-move scramble fast, 80ms/move). "Solve" → Kociemba solution → two playback modes:
  - **Follow mode (DEFAULT):** one move at a time, self-paced. The moving layer is highlighted with the accent band — the ENTIRE physical slab: the turning face's 9 stickers PLUS the adjacent 3-sticker strips on neighboring faces. All non-moving stickers dim to ~22% opacity. A curved arrow is drawn IN THE PLANE of the turning face, around its center, animated (flowing dashes). **Arrow sweep must match the turn amount: ~90° arc for quarter turns, ~180° for double turns.** Move card: big plain-language headline "Turn the ⬤ red side" with an inline center-color swatch (centers never move, so the moving face's center color reliably names the side on the user's physical cube); secondary line "Follow the arrow — just one quarter turn" (or "half turn"); notation (`R'`) demoted to a small muted mono chip. A large "I did it" button advances the cursor.
  - **Watch mode (secondary):** play/pause autoplay, prev/next, speed slider (0.5×–2×).
  - Progress "Move 7 of 21", move-chip list with current highlighted. Solver init on app load (worker) with a "preparing solver…" note until ready.
- **Copy map:** pure function `describeLayer(m: Move): { colorFace: Face; headline: string; detail: string }` in `ui/` with tests; color names derive from the fixed center-color map exported in PR-06.
- **Depends:** PR-05, PR-07.

#### ☑ PR-09 `[S]` Milestone-1 polish + empty/edge states
- **Scope:** Solved-state detection with a small celebration (confetti or pulse — CSS only), disable Solve when already solved, handle "user scrambles during playback" (scramble cancels playback and clears queue), responsive layout pass for phone-width, keyboard: space = play/pause, arrows = step.
- **Depends:** PR-08.

> ### ✅ CHECKPOINT 1 (delivery manager, on the deployed Pages URL)
> 1. Scramble → Solve → autoplay to the end: cube visibly ends solved.
> 2. Step backward/forward repeatedly mid-solution — no drift, progress counter consistent.
> 3. Works on your phone (touch-rotate the cube, controls usable).
> 4. Refresh mid-anything — app recovers cleanly.
> Do not start Phase 4 until this passes. This checkpoint proves engine + renderer + animator, which every later phase trusts blindly.

### Phase 4 — Manual color input (permanent scan fallback)

#### ☑ PR-10 `[S]` Unfolded cube editor
- **Scope:** `/edit` screen: unfolded (cross-shaped) 2D cube, tap a sticker → cycle or pick from a 6-color palette. Centers fixed (they define the color scheme). Live validation banner driven by `validate()`: friendly message per `ValidationIssue` kind (write a `describeIssue()` map with tests — e.g. `corner-orientation` → "One corner appears twisted. Check the highlighted corners."). "Solve this cube" button enabled only when valid; routes into the Phase-3 solve screen with this state.
- **Depends:** PR-09, PR-04.

#### ☑ PR-11 `[S]` Issue highlighting
- **Scope:** where a `ValidationIssue` can be localized (bad piece, twisted corner), highlight the offending stickers on the 2D editor. Extend `validate()`'s internal cubie module to report positions — additive change only; contract in section 4 unchanged (`invalid-piece.detail` already carries text; add a parallel internal API for positions rather than changing the public type).
- **Depends:** PR-10.

### Phase 5 — Camera scanning

#### ☑ PR-12 `[S]` Camera plumbing
- **Scope:** `scan/camera.ts`: `getUserMedia` wrapper — request rear camera on mobile (`facingMode: 'environment'`), default cam on desktop, mirrored preview on desktop only. Permission-denied and no-camera states with instructions + "enter colors manually instead" escape hatch to `/edit`. Scan screen skeleton: live video, centered square guide with 3×3 grid overlay (canvas on top).
- **Depends:** PR-09.

#### ☑ PR-13 `[O]` Color sampling + classification
- **Scope:** `scan/colorDetect.ts` (pure — takes `ImageData`, returns samples; NO video/DOM types) + `scan/calibrate.ts`.
  - Sampling: for each of the 9 grid cells, take the median RGB over a small central patch (~15% of cell size) — median, not mean, to reject glare pixels.
  - Convert to HSV.
  - Classification: nearest centroid among the six calibration centroids, distance = weighted hue (circular!), saturation, value. Until calibration exists (first faces), fall back to fixed default centroids; mark low-confidence.
  - Calibration: after all six centers have been captured, recompute centroids from the actual center-sticker samples and reclassify all stored faces.
  - Known hard cases to handle explicitly, with fixture tests: white vs yellow under warm light (separate on saturation before hue), red vs orange (tightest hue margin — widen the patch and trust calibration), glare (median + confidence penalty when patch variance is high).
- **Tests:** fixture `ImageData` patches (generate synthetic patches in tests + at least a handful of hardcoded real-world RGB triples per color, including warm-light white and dim orange) classify correctly; circular hue distance unit-tested (hue 358 vs 2 must be "close").
- **Depends:** PR-12 (types only; the module itself is pure and testable without it).

#### ☑ PR-14 `[S]` Guided 6-face scan flow (auto-capture) — SHIPPED, SUPERSEDED BY PR-26
- Original auto-capture flow. Shipped but had recurring capture bugs (arm/confidence deadlock, over-firing, capturing the background with no cube present). **Replaced by the tap-to-capture redesign in PR-26.** Left here for history; do not build against this spec.

#### ☐ PR-15 `[S]` Review & correct + handoff to solve
- **Scope:** after 6 faces (each already Confirmed per-face in PR-14): full unfolded cube summary with any still-low-confidence stickers outlined, tap-to-fix reusing the PR-10 editor component, `validate()` gate, then into the solve flow. "Rescan face X" action. Persist `ScanSession` to `sessionStorage` so an accidental refresh doesn't lose confirmed faces.
- **Note:** per-face freeze-frame confirm now happens in PR-14, so this screen is a final whole-cube check + validation gate, not the first time the user sees detected colors.
- **Depends:** PR-14, PR-10.

> ### ✅ CHECKPOINT 2 (delivery manager, real cube in hand)
> **Status: NOT YET RUN on a real device.** PR-26 shipped, plus two follow-up
> fixes it surfaced the need for once code review dug into the freeze-frame
> path (no physical cube involved in finding either — both were caught by
> tracing the capture pipeline and empirical probing, then locked in with
> regression tests):
> - `fix/freeze-frame-capture-mismatch` (#21): the shutter froze a
>   `~200ms`-stale sample from the background polling tick instead of the
>   frame at the actual moment of the tap, so the freeze-frame could show
>   different classifications than the live preview just showed. Capture is
>   now synchronous with the tap, and the freeze-frame/live-preview
>   classification path was unified into one function (it wasn't before).
> - `fix/red-orange-and-manual-edit` (#22): confirmed center-anchored
>   calibration was already correctly wired (no bug found there); widened
>   the sample patch and added fixture tests against warm-light-shifted
>   red/orange RGB values. Also: tapping *any* sticker on the freeze-frame
>   (not just dashed ones) now opens a 6-color picker instead of cycling —
>   see the updated PR-26 deviation note below.
>
> - `feat/scan-live-3d-cube` (PR-27): replaced the freeze-frame Confirm/Retake
>   step (tested above) with a live 3D cube — see PR-27's entry in Phase 9.
>   Capture no longer freezes the video or blocks on low confidence; only the
>   duplicate-center guard blocks it now. Re-verify items 1-3 below against
>   this flow, not the freeze-frame one.
>
> All of the below still needs a real phone + real cube pass — nothing here
> has been physically verified yet (PR-27 only got a headless-Chromium
> fake-camera smoke run, see its entry):
> 1. Scan your actual cube on your phone in normal room lighting — tap-to-capture each face onto the live 3D cube, end to end into a correct solve.
> 2. Point the camera at a wall/your face with NO cube — nothing captures without a tap; a duplicate/implausible read still gets caught by the duplicate-center guard and final `validate()`, not by refusing the tap.
> 3. Deliberately mis-read one sticker — fix it by tapping that sticker directly on the 3D model; validation catches impossible states with a readable message.
> 4. Deny camera permission — manual entry path works fully.
> 5. Try the live-dots toggle both ways on your phone; tell the architect which felt better so we can set the default.
> Expect to iterate on PR-13 color thresholds here. File follow-up issues rather than expanding scope.

### Phase 6 — Learn Mode (custom LBL solver)

**Architecture for all Phase-6 PRs:** solver lives in `core/solvers/lbl/`, one module per stage, each exporting `solveStage(state): { moves: Move[] }` that brings the cube from "previous stages complete" to "this stage complete", plus a predicate `isStageComplete(state): boolean`. An orchestrator runs stages in order, concatenates, and wraps in `Solution.phases` with `teaching` text. Reuse the cubie decomposition from PR-04. Technique per stage: locate target piece via cubie decomposition → case analysis → apply known algorithm/setup moves. NO search/BFS beyond trivial setup-move enumeration; this keeps solutions human-followable and the code debuggable.

**Property test (added in PR-16, must pass with every stage PR, grows as stages land):** for 1,000 random scrambles, run all implemented stages; assert each stage's completion predicate afterward, assert total move count < 300, and (once all stages land) assert `isSolved`.

**Visual verification (mandatory in every stage PR, for delivery-manager progress checks):** each stage PR adds/extends a `/dev` demo button — "Scramble, then solve through <stage>" — which scrambles the 3D cube and animates all implemented stages in sequence. The delivery manager must be able to watch, e.g., the white cross visibly form (PR-16), the full white layer complete (PR-17), and so on, on the deployed URL after each merge.

#### ☑ PR-16 `[O]` LBL scaffolding + white cross
- Orchestrator, stage interface, property-test harness, `white-cross` stage + its completion predicate.
#### ☐ PR-17 `[O]` White corners
#### ☐ PR-18 `[O]` Middle-layer edges
#### ☐ PR-19 `[O]` Yellow cross + yellow edges (two stages, one PR — they share case tables)
#### ☐ PR-20 `[O]` Corner position + corner orientation → full solve
- PR-20 additionally: register LBL in the solver registry; assert the full 1,000-scramble property test.
- **Each of PR-16..20 depends on the previous.** These are the hardest PRs in the project. If any stage fights back, reduce scope to landing that single stage correctly — never merge a stage whose property test is flaky.

#### ☐ PR-21 `[S]` Learn Mode UI
- **Scope:** mode picker after validation ("Quick solve — about 20 moves" / "Learn as you go — more moves, you'll understand them"). In Learn playback: stage banner (title + teaching text), per-stage progress ("Stage 2 of 7 · move 4 of 12"), stage-complete beat (brief pause + highlight) before the next stage starts.
- **Depends:** PR-20, PR-09.

### Phase 7 — Checkpoint re-scan loop (the product's signature feature)

#### ☐ PR-22 `[O]` Session engine + drift recovery
- **Scope:** implement `SolveSession` logic as pure core code (`core/session.ts`): batching (Kociemba: checkpoint every 12 moves; LBL: at phase boundaries), `expectedState()` derivation, and `reconcile(scanned: FaceletString)` returning `'match' | 'resolve-needed' | 'already-solved'`. On drift: re-solve from the scanned state with the same solver and splice into a fresh session (LBL re-solve naturally restarts at the right stage since earlier predicates already pass). UI: after each batch, "Now try these N moves on your cube" screen → "Check my cube" → condensed re-scan (reuse Phase-5 flow) → on match, encouraging continue; on drift, a NON-judgmental message ("Looks like the cube took a different path — no problem, here's the way from where you are") and the new solution resumes. Never show the user an error for drifting; recovery is the feature.
- **Tests:** session/batching/reconcile logic fully unit-tested including drift mid-LBL-stage.
- **Depends:** PR-15, PR-21.

> ### ✅ CHECKPOINT 3 (delivery manager)
> 1. Full journey on your phone with your real cube, Learn Mode, following moves physically, re-scanning at each stage boundary — reach a solved cube.
> 2. Deliberately make a wrong turn mid-batch, re-scan — app recovers gracefully and you still reach solved.
> This is the product promise. Budget real time with a real cube.

### Phase 8 — Polish

#### ☐ PR-23 `[S]` Ghost preview loop + visual polish
- **Ghost preview loop:** in follow mode, the highlighted layer performs the upcoming turn as a slow ghost preview on repeat (turn ~90°, ease back, brief pause, loop) until "I did it" is pressed — watch-then-copy is the primary teaching mechanism on top of the PR-08 arrow. Must respect `prefers-reduced-motion` (fall back to the animated arrow only).
- Also: easing polish on the hidden-face auto-orbit (section 9 rule 7), subtle idle rotation on the home screen cube, solved celebration per `design-mocks.html` screen 7.
#### ☐ PR-24 `[S]` Quality floor
- Playwright smoke test (scramble → solve → autoplay → solved) in CI; accessibility pass (focus states, labels, reduced-motion respects animation off); Lighthouse mobile pass; README with screenshots.

---

### Phase 9 — Scan reliability (supersedes the PR-14 auto-capture flow)

#### ☑ PR-26 `[O]` Scan flow tap-to-capture redesign (SUPERSEDES PR-14)
- **Deviations from spec (documented per section 5):**
  - **Progress widget:** kept the existing 2D mini unfolded-cube cross (from PR-14) instead of a small 3D `CubeRenderer` widget. Reasons: (1) a second live WebGL context for a corner widget is real GPU/battery cost on the phones this flow targets; (2) "unscanned face" has no representable value in the locked 54-char facelet contract (D3) that `CubeRenderer.setState` accepts, so an unscanned face would have to render as some arbitrary/misleading color rather than cleanly blank, which the 2D version already does correctly. Flagging for the delivery manager rather than silently doing something else.
  - **Responsive phone/laptop split:** not implemented — kept the existing single fixed-width (`max-width: 380px`) layout from PR-12/14. A wide-viewport "viewfinder + progress cube beside it" laptop layout was left out of scope to keep this PR's diff reviewable; worth a follow-up if desktop usage turns out to matter.
  - **Reused PR-10 editor** in spirit (same `STICKER_COLORS`/`.palette`/`.palette-swatch` CSS and interaction pattern) rather than importing `EditScreen` itself — the freeze-frame is a single-face 3×3 grid mid-scan, not the 6-face unfolded cross `EditScreen` renders, so sharing the component directly would have meant threading a single-face mode through it. Originally shipped as tap-to-cycle through the 6 colors to keep the freeze-frame compact; **changed in the `fix/red-orange-and-manual-edit` follow-up (#22)** to tap-opens-a-picker (a `.palette` row of all 6 swatches, reusing EditScreen's exact pattern) — cycling made it easy to read "still cycling past the right answer" as "no fix available," and made it unclear that stickers with no flag were still correctable. Every cell (not just dashed ones) opens the picker now.
- **Why:** the shipped auto-capture flow (PR-14) repeatedly misfired — arm/confidence deadlock, over-firing all six faces from one, and capturing a plain background (face/wall/plant) as a valid white face. Root cause: the app tried to decide on its own whether a cube was present and steady. This PR removes that guesswork.
- **Design principle:** the app never guesses whether a cube is present or steady — the user confirms every capture with a tap. **DELETE** the auto-capture state machine (ARMED/STABLE/COOLDOWN), presence/lattice detection, and the "stable for ~1s" auto-fire — do not port them. **KEEP** the PR-13 color classifier and the duplicate-center guard (both work).
- **Viewfinder:** L-shaped **corner brackets** framing the target face (NOT a grid over the cube — stickers stay fully visible). Brackets double as alignment/distance guide. Center label names the face to show ("Show the side with the RED center").
- **Capture:** fixed order U, R, F, D, L, B with an exact hold instruction per face (in a comment AND the UI). Control bar = **Previous / Capture (shutter) / Next**. Tap shutter → **freeze the frame**.
- **Freeze-frame confirm:** frozen still with the 9 detected colors overlaid + **Confirm / Retake** (no hold-steady pressure; catches misreads per-face; blurry → Retake).
  - **Confirm DISABLED while any of the 9 cells is low-confidence** (amber dashed).
  - **Manual fix:** tap any sticker on the frozen frame to set its color (reuse PR-10 editor); fixing the dashed cells unlocks Confirm — never a dead end.
  - **Duplicate-center guard (KEEP):** never confirm a face whose center color is already stored; show "That's the <color> side again — now show the side with the <color> center."
- **Live detected-color dots:** small per-cell dot on the live video, behind a toggle, **defaulting OFF** (clean viewfinder). Compared on-device at Checkpoint 2 to set the default.
- **Progress:** big viewfinder as hero + a **small 3D progress cube** in a corner (reuse PR-06 `CubeRenderer`), filling in face by face. Not a 50/50 split.
- **Responsive:** phone = viewfinder fills screen, controls + progress cube in a bottom strip; laptop = wide viewfinder with progress cube beside it.
- **Tests (mandatory):** capture-eligibility is a pure function `{classifications, confidences} → { canConfirm: boolean; blockingCells: number[] }` — unit-test: any low-confidence cell ⇒ canConfirm false; all confident ⇒ true; duplicate center ⇒ blocked with message. Do not change types.ts.
- **After merge:** re-run CHECKPOINT 2 (now including: camera on a wall/face with no cube captures nothing).
- **Depends:** PR-13, PR-10, PR-06.

#### ☑ PR-27 `[O]` Scan flow live 3D cube redesign (SUPERSEDES PR-26's freeze-frame confirm)
- **Why:** replaces the shutter→freeze→Confirm/Retake step with a live `CubeRenderer` (PR-06) below the viewfinder — the model's current face fills in live with detected colors as the user points at their cube, so they compare the model against the real cube at a glance instead of reviewing a still. The camera feed itself is now always live; there is no frozen frame at any point.
- **Flow:** point at face → 3D cube's current face updates live → tap **Capture** to lock that face onto the model (no auto-advance) → **Next**. Controls are always **Previous / Capture / Next** in live mode; a captured face shows **Previous / Retake / Next** instead (tap-to-fix covers per-sticker correction, so Retake is for "reshoot the whole face").
- **Manual fix on the 3D cube:** tapping any sticker on an already-captured face of the model opens the PR-10-pattern 6-color palette and sets that sticker's color, via `CubeRenderer.pickSticker`/`onStickerTap` (new: screen-point raycast + tap-vs-drag detection) — any captured sticker is editable at any time, not just the current face's.
- **Colors:** the model paints the LOCKED `STICKER_COLORS` palette (`CubeRenderer.paintSticker`/`paintFace`, new: direct per-sticker color, bypassing `setState`'s facelet string, since D3's `Face` alphabet has no "not yet scanned" value for the other 5 faces mid-scan), never raw sample RGB.
- **Deviations from spec (documented per section 5):**
  - **Superseded PR-26's own progress-widget deviation note**: PR-26 deliberately kept a 2D mini cross instead of a 3D progress cube (GPU cost + no "unscanned" facelet value). This PR reintroduces exactly that 3D widget, at full size in the main flow rather than a corner — the "unscanned face" problem is solved by painting directly (`paintSticker`), not through `setState`. The 2D mini-map is removed as redundant now that the full 3D cube shows the same progress.
  - **Capture no longer blocked by low confidence** — only the duplicate-center guard blocks Capture now; a low-confidence sticker is marked with an amber outline on the model (`CubeRenderer.setStickerFlag`) and left to manual tap-to-fix. `captureEligibility.ts`'s `canConfirm`/`blockingCells` are still computed (tests unchanged) but no longer gate the shutter — only its `duplicateMessage` does.
  - **PR-size guidance:** this PR's diff is ~480/-475 lines, over the <400-line target — flagged rather than split, since it's a single atomic UI replacement (freeze-frame → live cube) that has no clean midpoint to land separately without leaving the scan flow broken.
- **Verified:** headless-Chromium smoke run (fake camera device) through capture → orbit-to-face → low-confidence flag → duplicate-guard block → tap-to-fix palette, zero console errors. No real device/cube pass yet — folded into the CHECKPOINT 2 re-run below.
- **Depends:** PR-26, PR-10, PR-06.

#### ☑ PR-28 `[O]` Scan color rule + nine boxes (SUPERSEDES PR-27's live 3D cube)
- **Why:** on a real cube, dull greens read as white and oranges as red, and the tilted, un-mirrored 3D cube could not be compared with the webcam video.
- **Color rule (still D7: HSV, nearest centroid, center-calibrated):** decide white vs colored on saturation, then compare hue only, against camera-realistic default centroids. Close red/orange calls are marked unsure. Real photo colors are locked in as fixtures.
- **Nine boxes** over the video replace the brackets, live dots and 3D cube. Capture holds that face's photo behind the boxes for checking and tap-to-fix.
- **Dropped taps:** the camera stream was re-attached on every render, so Capture sometimes found no frame. It now attaches once.
- **Leftover:** `CubeRenderer`'s sticker painting/tapping methods are no longer used by the scan screen.

#### ☑ PR-29 `[O]` Judge all 54 stickers together
- **Why:** red and orange can be only a few degrees of hue apart on a webcam, too close for any fixed boundary.
- **How (`scan/resolveCube.ts`, still D7):** after the sixth face, assign every sticker at the lowest total distance with exactly nine of each color, starting from the six centers and refining each color to its average. Centers and hand-set colors are never changed. Any sticker the rule moved is marked unsure.
- **Limit:** a single-face rescan has no samples for the other five faces, so it still judges stickers one at a time.

#### ☑ PR-30 `[O]` Read an off-center cube, fix one-sticker mix-ups
- **Why:** first full real scan got 52 of 54. The cube sat high and left, so one box read white plastic; nine-of-each then recolored a real white to match.
- **Off-center (`fitGrid`):** before sampling, find the small shift that makes all nine samples most even together. Shared by the live preview and Capture; the shutter itself is unchanged.
- **Mix-ups (`findOnlySwap`):** if the cube is impossible and exactly one swap of two stickers makes it possible, apply it and mark both unsure. Never touches centers or hand-set colors; with several candidates it changes nothing.

#### ☑ PR-31 `[S]` Clearer scan counter and review screen
- **Counter:** shows the face on screen ("Face 4 of 6 · captured") and only moves on with Next.
- **Problem pieces:** named by color and outlined in solid pink, separate from the dashed "unsure" outline.
- **Confirm step (`ConfirmSticker`):** one unsure sticker at a time beside its photo: Yes / Change, or "All look right". While the cube is impossible it goes on to other suspect stickers (`stickersToCheck`). Answers survive rescanning a face. Photos stay in memory only (D8).
- **Out of scope:** auto-capture (declined).

#### ☑ PR-32 `[S]` Make the top color obvious while scanning
- **Why:** a real scan read all 54 colors right, but red, orange and blue were held a quarter turn round. The top color was only in a sentence.
- Colored "WHITE side up" bar above the nine boxes, a shorter instruction with swatches, and a reminder on sides where the top color changes (red, yellow, orange).

#### ☑ PR-33 `[O]` Turn sides that were held wrongly, one short message
- **Turned sides (`src/core/turnedSides.ts`):** tries all 4^6 ways the sides could have been held. Exactly one possible cube: apply it and say which sides were turned. Several: name the sides to rescan, never guess.
- **One problem at a time (`findReviewProblem`):** one sentence, one outlined piece. When too many pieces are wrong for a few misreads, no outlines and no sticker questions, only which sides to rescan.

#### ☑ PR-34 `[O]` Move arrow you can always see
- **Why:** on a real solve the one-pixel arrow was hard to see, and missing on bottom, left and back turns (11 of 22 moves).
- Big solid arrow on the visible part of the moving row (`arrowPath`), a still cube, and a slow repeating demo (`demoFrame`) that counts 1, 2 on double turns. No demo with reduced motion.
- **Later:** a slimmer arrow was discussed and parked.

#### ☑ PR-35 `[S]` Solve screen in plain words
- **Why:** it will be used by people new to cubes, including a 7-year-old. "Half turn" was missed, and "clockwise" and the codes were confusing.
- One instruction as seen from the front ("Turn the bottom row to the right"), a ×2 badge, a "white on top, green facing you" reminder, and one button: "Done, next move". Scramble and Solve only show when there is no solution to follow.
- Codes stay, with the current one explained (`CodeStrip`). Autoplay and the speed slider are removed.
- **Parked:** "My cube looks different" recovery; shorter solutions.

#### ☑ PR-36 `[S]` Scan steps a child can follow
- **Why:** "Show white, with blue on top" was not understood: a mixed cube has no white side. A wall in view was called "the white side again", and the sixth photo vanished before it could be checked.
- Two steps with a picture, always naming the sticker "in the middle". A wrong side is only reported after tapping Capture, and never replaces the instruction.
- Every side, the last one and single rescans included, stays on screen until the user moves on.
- **Left out:** hiding the live colors until a cube is in view. The test cube has white plastic, so white stickers show no lines to detect, and a pale wall looks the same.

#### ☑ PR-37 `[S]` Start page and a cube that stays still
- **Why:** the first page led with a dead Solve button and small scan links, and the looping demo hid what the cube looks like now.
- `HomeScreen`: one big "Scan my cube", "Enter colors by hand", three picture steps, and a practice cube in place of Scramble.
- The picture is still and labeled; "Show me the turn" plays the move once and fades back.

### Phase 10 — Learning to solve it (reshapes Phase 6's UI)

Lessons for a complete beginner, agreed from a clickable mockup. Changes to the original Phase 6 plan: step 1 starts with a daisy, and the cube is turned over once, before the daisy, so yellow is on top for every step. Steps not built yet show as "Coming soon".

#### ☑ PR-38 `[S]` Learning path and "Meet your cube"
- `LearnPath` lists the seven steps. Five tiny lessons: middles never move, edges, corners, how to hold it, three turns.
- `LessonCube` is the app's 3D cube with gray stickers (`UNIMPORTANT`) and marks placed by `stickerOnScreen`.
- **Out of scope:** saving progress between visits (D8).

#### ☑ PR-39 `[O]` Step 1: daisy and white cross on the learner's own cube
- `turnOver` gives the cube as held with yellow on top. `planDaisy`/`planCross` plan each white edge and the reason for every turn; tested on 1,000 mixed cubes, and on a half-finished cross after a new scan. Always four petals, so the cube matches the goal picture.
- `FollowTurns` is the lesson screen later steps reuse: one turn, why, "Show me the turn", "Done, next turn".
- PR-16's `whiteCross.ts` solves with white on top and now only serves the dev demo. PR-17 to 20 should plan from a turned-over cube like `daisy.ts` does.
- **Later:** "Try it from memory" and choosing the next turn yourself (practice PR).

---

## 10. Risk register (architect's notes to implementers)

| Risk | Mitigation already designed in |
|------|-------------------------------|
| Facelet↔3D mapping bug renders plausibly-wrong cubes for weeks | PR-06 mandates manual photo verification + a unit test on the mapping table itself |
| Animation drift after many step/undo operations | PR-07 bake-to-facelets requirement |
| Red/orange + white/yellow misclassification | PR-13 center calibration, median sampling, saturation-first split, confidence surfacing in PR-15 |
| LBL solver silently wrong on rare states | 1,000-scramble property test gated in CI from PR-16 onward |
| cubejs API guessed wrong | PR-05 explicitly requires reading its README before wiring |
| Scope creep in any session | Out-of-scope lists + `BLOCKED:` convention + PR size cap |

## 11. How to run this with Claude Code

1. Create the GitHub repo, commit this file as `tasks.md` at root.
2. Per task, start a session with: *"Read tasks.md and CLAUDE.md. Implement PR-NN only. Follow section 4 contracts exactly. Open a PR against main."*
3. Use the `[S]`/`[O]` tags to pick the model; Opus for PR-02, 04, 07, 13, 16–20, 22, 26.
4. Review PRs yourself at minimum for: contract changes (reject), out-of-scope code (reject), missing tests on core (reject).
5. At each ✅ CHECKPOINT, test on the deployed URL before authorizing the next phase.

---

## 12. Visual design direction (architect-approved, applies from PR-08 onward)

**STATUS: LOCKED** — approved by the delivery manager. Visual source of truth: **`design-mocks.html` at repo root** (all seven screens: home, solve/follow mode, camera scan, scan review, manual editor, learn checkpoint, celebration). This section plus the mocks define "done" for UI PRs; palette, cue design, card hierarchy, and copy tone are binding, exact pixel spacing is not.

Principle: **a dark, quiet stage — the cube is the only colorful thing on screen.** Implementers match this spec, not personal taste.

**Design tokens (put in CSS variables in PR-08; all UI derives from these):**

| Token | Value | Use |
|---|---|---|
| `--cc-bg` | `#14161B` | App background |
| `--cc-surface` | `#1D2026` | Cards, panels |
| `--cc-border` | `#2A2E36` (`#232730` for section dividers) | Hairlines |
| `--cc-text` | `#E8EAED` | Primary text |
| `--cc-text-2` | `#9AA0AB` | Secondary text |
| `--cc-accent` | `#8B7CF6` (tint bg: `rgba(139,124,246,.14)`, tint text: `#B7ACFA`) | THE one interface accent |
| Sticker colors | W `#F5F5F0` · Y `#FFD500` · G `#009B48` · B `#0046AD` · R `#B71234` · O `#FF5800` | Single exported map (PR-06), reused by 3D renderer, 2D editor, scan preview |

**Rules:**
1. The accent is violet BECAUSE no Rubik's cube contains violet — an interface highlight can never be mistaken for a sticker. Never use any of the six sticker colors to convey UI meaning (progress, buttons, states). Amber dashed outline is the sole exception, reserved for low-confidence scan cells.
2. Move notation is ALWAYS monospace. The plain-language instruction is the signature element of every solve view; the codes sit in a strip below it with the current one explained (amended 2027-01-01, PR-35).
3. Rotation cues (PR-23 halos) render in the accent violet, never in face colors.
4. Microcopy is encouraging and never blames the user. Drift recovery language: "Looks like the cube took a different path — no problem, here's the way from where you are." No error styling for drift; it is a normal, supported flow.
5. Layout: desktop = cube stage left, control panel right; mobile = cube top, controls bottom sheet-style. Scan screen: instruction above camera, 3×3 guide centered, mini unfolded-cube progress + capture control below.
6. **Natural cube view (PR-06):** the solve view always shows one solid cube in three-quarter view — exactly three faces visible (Up + Front + Right by default), all faces sharing edges, matching how a person actually holds a cube. Never an exploded, detached, or unfolded rendering in any solve/playback view. The flat unfolded layout is reserved strictly for the manual editor (PR-10) and scan progress mini-map (PR-14).
7. **The cube never swings round (amended 2027-01-01, PR-34).** White stays on top and green in front for the whole solve. Moves on the hidden sides (B, D, L) are explained on the part of the moving row that can be seen. _Was: auto-orbit to the hidden side, which only happened after "I did it" and left half of all moves with no visible arrow._
8. **Move guidance stack (amended 2027-01-01 with the delivery manager, after testing on a real cube):** dim everything static → violet outline around the moving row → one big arrow along it, with dark and white edges → the row shows the turn once, only when asked → plain words from the user's point of view. The still picture is the user's cube right now, to compare with (amended again the same day, PR-37: a looping demo left no steady picture). Double turns are shown as two turns with a teal ×2. Each layer must work alone; no hand illustrations or voice prompts.
9. **The user sets the pace** everywhere a solution plays. The app never moves on without "Done, next move"; "Show me the turn" replaces the old watch mode (amended 2027-01-01, PR-35). Target comprehension level: a 7-year-old following along with a real cube.
