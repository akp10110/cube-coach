import * as THREE from 'three'
import type { Face, FaceletString, Move } from '../core/types'
import { faceletAt } from '../core/facelets'
import {
  ACCENT_COLOR,
  CUBE_BODY_COLOR,
  LOW_CONFIDENCE_COLOR,
  STAGE_COLOR,
  STICKER_COLORS,
  UNIMPORTANT_COLOR,
  dimColor,
} from './colors'
import { buildArrow } from './arrowGeometry'
import { AXIS_INDEX, angleForMove, arrowPath, demoFrame } from './cue'
import type { DemoFrame } from './cue'
import {
  angleDelta,
  DEFAULT_PITCH,
  DEFAULT_YAW,
  isFaceVisible,
  orientationShowingFace,
} from './orientation'
import {
  CUBELET_COORDS,
  MAPPINGS_BY_CUBELET,
  cubeletKey,
  type CubeletCoord,
  type LocalFace,
} from './cubeletMap'
import { CAMERA_DISTANCE, CAMERA_FOV, CUBELET_SIZE, SPACING } from './stickerOnScreen'

// BoxGeometry's material group order is [+x, -x, +y, -y, +z, -z], which is
// exactly the px/nx/py/ny/pz/nz order cubeletMap.ts uses for LocalFace.
const LOCAL_FACE_ORDER: readonly LocalFace[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz']

/** Local-face outward normal + the two in-plane axes, used to build each
 *  cubelet's cue outline (a square line loop just outside the sticker). */
const LOCAL_FACE_NORMAL: Readonly<Record<LocalFace, THREE.Vector3>> = {
  px: new THREE.Vector3(1, 0, 0),
  nx: new THREE.Vector3(-1, 0, 0),
  py: new THREE.Vector3(0, 1, 0),
  ny: new THREE.Vector3(0, -1, 0),
  pz: new THREE.Vector3(0, 0, 1),
  nz: new THREE.Vector3(0, 0, -1),
}

const OUTLINE_EPSILON = 0.02
const ORBIT_DURATION_MS = 400
/** Arrow sizes, in cubelets. Dark edge, white edge, then the accent, so it
 *  stands out on every sticker color. */
const ARROW_HEAD_SIZE = 0.227
const ARROW_LAYERS = [
  { color: STAGE_COLOR, lineWidth: 0.227, headBorder: 0.12 },
  { color: '#FFFFFF', lineWidth: 0.173, headBorder: 0.067 },
  { color: '#6F5CF2', lineWidth: 0.113, headBorder: 0.007 },
]
/** Below this screen-pixel movement between pointerdown and pointerup, a
 *  gesture counts as a tap (sticker pick) rather than a drag-rotate. */
const TAP_MOVE_THRESHOLD_PX = 6

/** What the demo is showing right now. */
export type DemoStep = Pick<DemoFrame, 'phase' | 'count'>
export const DEMO_AT_REST: DemoStep = { phase: 'before', count: 0 }

interface Cubelet {
  mesh: THREE.Mesh
  materials: THREE.MeshBasicMaterial[]
  /** localFace -> (face, index) into the facelet string, only for outer faces. */
  stickers: Partial<Record<LocalFace, { face: Face; index: number }>>
  /** Undimmed color of each outer face. */
  colors: Partial<Record<LocalFace, string>>
  /** Accent outline shown around a sticker while it's part of the active move cue. */
  outlines: Partial<Record<LocalFace, THREE.LineLoop>>
  /** Amber outline shown on a sticker flagged low-confidence during a scan
   *  (setStickerFlag) — a separate layer from `outlines` so a scan's
   *  confidence marks and a solve's move cue (different colors, different
   *  call sites, never simultaneous) can never step on each other. */
  flagOutlines: Partial<Record<LocalFace, THREE.LineLoop>>
  /** Fixed grid coordinate this cubelet's mesh always rests at between moves. */
  coord: CubeletCoord
}

/** Where one facelet position (face,index) lives in the mesh graph — built
 *  once so paintSticker/setStickerFlag are O(1) instead of re-scanning all
 *  27 cubelets on every call (paintSticker runs every ~200ms per live
 *  sticker during a scan). */
interface StickerLocation {
  cubelet: Cubelet
  localFace: LocalFace
}

function stickerKey(face: Face, index: number): string {
  return `${face}${index}`
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
}

/** A square line loop matching one face of a CUBELET_SIZE box, offset
 *  outward by OUTLINE_EPSILON along its normal so it doesn't z-fight the
 *  sticker material underneath. */
function buildOutlineGeometry(localFace: LocalFace): THREE.BufferGeometry {
  const half = CUBELET_SIZE / 2
  const normal = LOCAL_FACE_NORMAL[localFace]
  const axis = normal.x !== 0 ? 'x' : normal.y !== 0 ? 'y' : 'z'
  const offset = half + OUTLINE_EPSILON
  const sign = normal.x + normal.y + normal.z

  const corners: [number, number][] = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ]

  const points = corners.map(([a, b]) => {
    if (axis === 'x') return new THREE.Vector3(sign * offset, a, b)
    if (axis === 'y') return new THREE.Vector3(a, sign * offset, b)
    return new THREE.Vector3(a, b, sign * offset)
  })

  return new THREE.BufferGeometry().setFromPoints(points)
}

/** Renders a 3D cube for a given facelet state (D6) and animates quarter/half
 *  turns of a single layer (PR-07). Colors are always keyed by fixed grid
 *  position (see setState), so a move's visual effect is: tween the 9
 *  affected cubelets through the physical turn, then snap them back to their
 *  resting grid transform and recolor via setState — this is what the PR-07
 *  "bake to facelets" requirement means here, and it is what eliminates any
 *  tween float drift regardless of how many moves have played. */
export class CubeRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly cubeGroup: THREE.Group
  private readonly cubelets: readonly Cubelet[]
  private readonly stickerLocations: ReadonlyMap<string, StickerLocation>
  private readonly resizeObserver: ResizeObserver
  private animationFrame = 0
  private disposed = false

  // Pointer-drag rotation of the whole cube view (no OrbitControls, D6).
  private dragging = false
  private lastX = 0
  private lastY = 0
  private yaw = DEFAULT_YAW
  private pitch = DEFAULT_PITCH

  // Tap-to-fix on the 3D model (scan flow): a plain tap (as opposed to a
  // drag-rotate) on a stickered cubelet face reports (face,index) so the
  // caller can open a color picker for that exact sticker.
  private readonly raycaster = new THREE.Raycaster()
  private pointerDownAt: { x: number; y: number } | null = null
  private stickerTapCallback: ((sticker: { face: Face; index: number }) => void) | null = null

  // Move guidance (section 9 rule 8): see setCue.
  private cueMove: Move | null = null
  private readonly arrowScene = new THREE.Scene()
  private readonly arrowCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1)
  private readonly arrow = new THREE.Group()
  /** View the arrow was last drawn for. */
  private arrowView = ''
  private demo: { start: number; pivot: THREE.Group; cubelets: readonly Cubelet[] } | null = null
  private demoStep: DemoStep = DEMO_AT_REST
  private demoStepCallback: ((step: DemoStep) => void) | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setClearColor(STAGE_COLOR)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 100)
    this.camera.position.set(0, 0, CAMERA_DISTANCE)

    this.cubeGroup = new THREE.Group()
    this.scene.add(this.cubeGroup)
    this.cubelets = CUBELET_COORDS.map((coord) => this.buildCubelet(coord))
    this.stickerLocations = this.buildStickerLocations()
    this.applyOrientation()

    ARROW_LAYERS.forEach(({ color }, i) => {
      const material = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material)
      mesh.renderOrder = i
      mesh.frustumCulled = false
      this.arrow.add(mesh)
    })
    this.arrow.visible = false
    this.arrowScene.add(this.arrow)

    this.resizeObserver = new ResizeObserver(() => this.handleResize())
    this.resizeObserver.observe(canvas)
    this.handleResize()

    this.canvas.addEventListener('pointerdown', this.onPointerDown)
    window.addEventListener('pointermove', this.onPointerMove)
    window.addEventListener('pointerup', this.onPointerUp)

    this.animationFrame = requestAnimationFrame(this.renderFrame)
  }

  /** A lesson can put `UNIMPORTANT` in place of a sticker's letter to show it gray. */
  setState(facelets: FaceletString): void {
    for (const cubelet of this.cubelets) {
      for (const [localFace, sticker] of Object.entries(cubelet.stickers) as [
        LocalFace,
        { face: Face; index: number },
      ][]) {
        this.setSticker(
          cubelet,
          localFace,
          STICKER_COLORS[faceletAt(facelets, sticker.face, sticker.index)] ?? UNIMPORTANT_COLOR,
        )
      }
    }
  }

  /**
   * Paints one sticker's displayed color directly, bypassing the facelet
   * string entirely. D3's `Face` alphabet has no "not yet scanned" value, so
   * a view showing an in-progress, possibly-invalid partial cube (the live
   * scan preview) can't express that state through `setState` — this is the
   * escape hatch. Does nothing if (face,index) isn't an outer sticker.
   */
  paintSticker(face: Face, index: number, hex: string): void {
    const location = this.stickerLocations.get(stickerKey(face, index))
    if (!location) return
    this.setSticker(location.cubelet, location.localFace, hex)
  }

  /** Paints all 9 stickers of `face` in one call, row-major. */
  paintFace(face: Face, hexColors: readonly string[]): void {
    hexColors.forEach((hex, index) => this.paintSticker(face, index, hex))
  }

  /**
   * Shows or hides the low-confidence outline on one sticker — amber, the
   * section 9 rule 1 exception to "never use a sticker color for UI
   * meaning" — reserved for scan cells the classifier isn't sure about.
   * Independent of the move-cue `outlines` layer (different color, different
   * caller, never active at the same time on the same instance).
   */
  setStickerFlag(face: Face, index: number, flagged: boolean): void {
    const location = this.stickerLocations.get(stickerKey(face, index))
    if (!location) return
    const outline = location.cubelet.flagOutlines[location.localFace]
    if (outline) outline.visible = flagged
  }

  /**
   * Eases the camera to the nearest three-quarter view that brings `face`
   * into view, for views with no moves playing.
   */
  showFace(face: Face, durationMs = ORBIT_DURATION_MS): Promise<void> {
    const target = orientationShowingFace(face, this.yaw, this.pitch)
    return this.orbitTo(target.yaw, target.pitch, durationMs)
  }

  /**
   * Resolves a screen point (client coordinates, e.g. from a PointerEvent)
   * to the (face,index) sticker under it, if any — null over empty space,
   * the background, or an unstickered (interior) cubelet face.
   */
  pickSticker(clientX: number, clientY: number): { face: Face; index: number } | null {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1),
    )
    this.raycaster.setFromCamera(ndc, this.camera)
    const hit = this.raycaster.intersectObjects(
      this.cubelets.map((c) => c.mesh),
      false,
    )[0]
    if (!hit?.face) return null
    const cubelet = this.cubelets.find((c) => c.mesh === hit.object)
    const localFace = LOCAL_FACE_ORDER[hit.face.materialIndex]
    const sticker = cubelet?.stickers[localFace]
    return sticker ? { face: sticker.face, index: sticker.index } : null
  }

  /**
   * Registers (or, passing null, clears) a callback fired whenever a plain
   * tap — pointerdown then pointerup with negligible movement, as opposed to
   * a drag-rotate — lands on a stickered cubelet face. Used by the scan
   * flow's tap-to-fix; unused (never called) by the solve view.
   */
  onStickerTap(callback: ((sticker: { face: Face; index: number }) => void) | null): void {
    this.stickerTapCallback = callback
  }

  /**
   * Animates one move: attaches the 9 affected cubelets to a temporary pivot,
   * tweens the pivot's rotation through the turn (ease-in-out), then bakes —
   * detaches the cubelets, snaps them back to their fixed resting transform,
   * and recolors via setState from `nextState` so the result is pixel-exact
   * regardless of prior tween drift (PR-07 hard requirement).
   *
   * The view stays put, so "white on top, green facing you" holds for the
   * whole solve (section 9 rule 7).
   */
  async animateMove(move: Move, nextState: FaceletString, durationMs: number): Promise<void> {
    if (this.disposed) return
    this.setCue(null)
    await this.turnLayer(move, nextState, durationMs)
  }

  /**
   * Shows (or clears, when `move` is null) the guidance for an upcoming
   * move: the moving row keeps its colors and outline, the rest dims, a big
   * arrow runs along the part of the row that can be seen. Nothing moves
   * until `playDemo`.
   */
  setCue(move: Move | null): void {
    this.stopDemo()
    this.cueMove = move
    this.arrowView = ''
    this.arrow.visible = false
    const turning = move && angleForMove(move)
    for (const cubelet of this.cubelets) {
      const inLayer = !turning || cubelet.coord[AXIS_INDEX[turning.axis]] === turning.layer
      for (const localFace of Object.keys(cubelet.stickers) as LocalFace[]) {
        this.setSticker(cubelet, localFace, cubelet.colors[localFace], !inLayer)
        const outline = cubelet.outlines[localFace]
        if (outline) outline.visible = !!turning && inLayer
      }
    }
    if (!turning) return

    this.returnToGuideView()
  }

  /** Turns the whole cube over, front staying in front, then shows `nextState`. */
  async turnOver(nextState: FaceletString, durationMs: number): Promise<void> {
    this.setCue(null)
    const start = performance.now()
    await new Promise<void>((resolve) => {
      const step = (): void => {
        const t = Math.min(1, (performance.now() - start) / durationMs)
        if (this.disposed || t >= 1) {
          resolve()
          return
        }
        this.cubeGroup.rotation.z = Math.PI * easeInOutQuad(t)
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    if (this.disposed) return
    this.cubeGroup.rotation.z = 0
    this.setState(nextState)
  }

  /** Shows the cued move once. Only ever on request: the still picture is
   *  what the user compares with their own cube. */
  playDemo(): void {
    if (!this.cueMove || this.demo) return
    const { axis, layer } = angleForMove(this.cueMove)
    this.demo = {
      start: performance.now(),
      pivot: new THREE.Group(),
      cubelets: this.cubelets.filter((c) => c.coord[AXIS_INDEX[axis]] === layer),
    }
    this.cubeGroup.add(this.demo.pivot)
    for (const cubelet of this.demo.cubelets) this.demo.pivot.attach(cubelet.mesh)
  }

  /** Called whenever the demo enters a new phase or starts its next turn. */
  onDemoStep(callback: (step: DemoStep) => void): void {
    this.demoStepCallback = callback
  }

  private reportDemoStep(step: DemoStep): void {
    if (step.phase === this.demoStep.phase && step.count === this.demoStep.count) return
    this.demoStep = step
    this.demoStepCallback?.(step)
  }

  private stopDemo(): void {
    if (!this.demo) return
    for (const cubelet of this.demo.cubelets) this.restCubelet(cubelet)
    this.cubeGroup.remove(this.demo.pivot)
    this.demo = null
    this.canvas.style.opacity = ''
    this.reportDemoStep(DEMO_AT_REST)
  }

  private updateDemo(now: number): void {
    if (!this.demo || !this.cueMove) return
    const { quarters, count, phase, opacity, done } = demoFrame(this.cueMove, now - this.demo.start)
    if (done) {
      this.stopDemo()
      return
    }
    const { axis, angle } = angleForMove(this.cueMove)
    this.demo.pivot.rotation[axis] = Math.sign(angle) * quarters * (Math.PI / 2)
    this.canvas.style.opacity = String(opacity)
    this.reportDemoStep({ phase, count })
  }

  /** Redraws the arrow when the view or canvas shape changed. It is flat on
   *  the screen, over the cube, so it stays equally thick everywhere. */
  private updateArrow(): void {
    if (!this.cueMove) return
    const view = `${this.yaw}/${this.pitch}/${this.camera.aspect}`
    if (view === this.arrowView) return
    this.arrowView = view
    // Dragged away from the guide view, the arrow would float over the wrong side.
    this.arrow.visible = (['U', 'F', 'R'] as const).every((face) =>
      isFaceVisible(face, this.yaw, this.pitch),
    )
    this.cubeGroup.updateWorldMatrix(true, false)
    // Before the first render the camera still counts as being at the origin.
    this.camera.updateMatrixWorld()
    const points = arrowPath(this.cueMove).map((p) => {
      const v = new THREE.Vector3(p.x, p.y, p.z)
        .applyMatrix4(this.cubeGroup.matrixWorld)
        .project(this.camera)
      return { x: v.x * this.camera.aspect, y: v.y }
    })
    // Screen size of one cubelet at the cube's center.
    const unit = 1 / (this.camera.position.z * Math.tan((this.camera.fov * Math.PI) / 360))
    this.arrow.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh
      const layer = ARROW_LAYERS[i]
      mesh.geometry.dispose()
      mesh.geometry = buildArrow(points, {
        lineWidth: layer.lineWidth * unit,
        headSize: ARROW_HEAD_SIZE * unit,
        headBorder: layer.headBorder * unit,
      })
    })
    this.arrowCamera.left = -this.camera.aspect
    this.arrowCamera.right = this.camera.aspect
    this.arrowCamera.updateProjectionMatrix()
  }

  private returnToGuideView(): void {
    if (this.yaw === DEFAULT_YAW && this.pitch === DEFAULT_PITCH) return
    void this.orbitTo(DEFAULT_YAW, DEFAULT_PITCH, ORBIT_DURATION_MS)
  }

  /** Puts a cubelet back exactly where it rests between moves. */
  private restCubelet(cubelet: Cubelet): void {
    this.cubeGroup.attach(cubelet.mesh)
    const [x, y, z] = cubelet.coord
    cubelet.mesh.position.set(x * SPACING, y * SPACING, z * SPACING)
    cubelet.mesh.quaternion.identity()
    cubelet.mesh.scale.set(1, 1, 1)
  }

  private setSticker(
    cubelet: Cubelet,
    localFace: LocalFace,
    hex = CUBE_BODY_COLOR,
    dim = false,
  ): void {
    cubelet.colors[localFace] = hex
    cubelet.materials[LOCAL_FACE_ORDER.indexOf(localFace)].color.set(dim ? dimColor(hex) : hex)
  }

  /** Eases the camera view to a new (yaw, pitch), taking the shorter way
   *  around on yaw. Gives way if the user starts dragging. */
  private orbitTo(targetYaw: number, targetPitch: number, durationMs: number): Promise<void> {
    const startYaw = this.yaw
    const startPitch = this.pitch
    const yawDelta = angleDelta(targetYaw, startYaw)
    const pitchDelta = targetPitch - startPitch

    return new Promise((resolve) => {
      const start = performance.now()
      const step = (): void => {
        if (this.disposed || this.dragging) {
          resolve()
          return
        }
        const elapsed = performance.now() - start
        const t = Math.min(1, durationMs <= 0 ? 1 : elapsed / durationMs)
        const eased = easeInOutQuad(t)
        this.yaw = t >= 1 ? targetYaw : startYaw + yawDelta * eased
        this.pitch = t >= 1 ? targetPitch : startPitch + pitchDelta * eased
        this.applyOrientation()

        if (t >= 1) {
          resolve()
          return
        }
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
  }

  /** The actual layer-turn tween + bake, factored out of animateMove so the
   *  hidden-face orbit legs can wrap around it. */
  private turnLayer(move: Move, nextState: FaceletString, durationMs: number): Promise<void> {
    const { axis, layer, angle } = angleForMove(move)
    const axisIndex = AXIS_INDEX[axis]
    const layerCubelets = this.cubelets.filter((c) => c.coord[axisIndex] === layer)

    const pivot = new THREE.Group()
    this.cubeGroup.add(pivot)
    for (const cubelet of layerCubelets) pivot.attach(cubelet.mesh)

    return new Promise((resolve) => {
      const start = performance.now()
      const step = (): void => {
        if (this.disposed) {
          resolve()
          return
        }
        const elapsed = performance.now() - start
        const t = Math.min(1, durationMs <= 0 ? 1 : elapsed / durationMs)
        const eased = easeInOutQuad(t)
        pivot.rotation[axis] = angle * eased

        if (t >= 1) {
          for (const cubelet of layerCubelets) this.restCubelet(cubelet)
          this.cubeGroup.remove(pivot)
          this.setState(nextState)
          resolve()
          return
        }

        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.animationFrame)
    this.resizeObserver.disconnect()
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('pointerup', this.onPointerUp)
    for (const cubelet of this.cubelets) {
      cubelet.mesh.geometry.dispose()
      for (const material of cubelet.materials) material.dispose()
      for (const outline of Object.values(cubelet.outlines)) {
        outline.geometry.dispose()
        ;(outline.material as THREE.Material).dispose()
      }
      for (const outline of Object.values(cubelet.flagOutlines)) {
        outline.geometry.dispose()
        ;(outline.material as THREE.Material).dispose()
      }
    }
    for (const child of this.arrow.children) {
      const mesh = child as THREE.Mesh
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    }
    this.renderer.dispose()
  }

  private buildCubelet(coord: (typeof CUBELET_COORDS)[number]): Cubelet {
    const mappings = MAPPINGS_BY_CUBELET.get(cubeletKey(coord)) ?? []
    const stickers: Cubelet['stickers'] = {}
    for (const mapping of mappings) {
      stickers[mapping.localFace] = { face: mapping.face, index: mapping.index }
    }

    // Sticker colors are filled in by the first setState() call; until then
    // every face (including stickered ones) shows the plastic body color.
    const materials = LOCAL_FACE_ORDER.map(
      () => new THREE.MeshBasicMaterial({ color: CUBE_BODY_COLOR }),
    )

    const geometry = new THREE.BoxGeometry(CUBELET_SIZE, CUBELET_SIZE, CUBELET_SIZE)
    const mesh = new THREE.Mesh(geometry, materials)
    mesh.position.set(coord[0] * SPACING, coord[1] * SPACING, coord[2] * SPACING)
    this.cubeGroup.add(mesh)

    const outlines: Cubelet['outlines'] = {}
    const flagOutlines: Cubelet['flagOutlines'] = {}
    for (const localFace of Object.keys(stickers) as LocalFace[]) {
      const outline = new THREE.LineLoop(
        buildOutlineGeometry(localFace),
        new THREE.LineBasicMaterial({ color: ACCENT_COLOR }),
      )
      outline.visible = false
      mesh.add(outline)
      outlines[localFace] = outline

      const flagOutline = new THREE.LineLoop(
        buildOutlineGeometry(localFace),
        new THREE.LineBasicMaterial({ color: LOW_CONFIDENCE_COLOR }),
      )
      flagOutline.visible = false
      mesh.add(flagOutline)
      flagOutlines[localFace] = flagOutline
    }

    return { mesh, materials, stickers, colors: {}, outlines, flagOutlines, coord }
  }

  /** Reverse index from (face,index) to where it lives in the mesh graph —
   *  see `StickerLocation`'s doc comment for why this exists. */
  private buildStickerLocations(): ReadonlyMap<string, StickerLocation> {
    const locations = new Map<string, StickerLocation>()
    for (const cubelet of this.cubelets) {
      for (const [localFace, sticker] of Object.entries(cubelet.stickers) as [
        LocalFace,
        { face: Face; index: number },
      ][]) {
        locations.set(stickerKey(sticker.face, sticker.index), {
          cubelet,
          localFace,
        })
      }
    }
    return locations
  }

  private applyOrientation(): void {
    this.cubeGroup.rotation.set(this.pitch, this.yaw, 0)
  }

  private handleResize(): void {
    const width = this.canvas.clientWidth || 1
    const height = this.canvas.clientHeight || 1
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.dragging = true
    this.lastX = event.clientX
    this.lastY = event.clientY
    this.pointerDownAt = { x: event.clientX, y: event.clientY }
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.dragging) return
    const deltaX = event.clientX - this.lastX
    const deltaY = event.clientY - this.lastY
    this.lastX = event.clientX
    this.lastY = event.clientY
    const ROTATE_SPEED = 0.008
    this.yaw += deltaX * ROTATE_SPEED
    this.pitch += deltaY * ROTATE_SPEED
    this.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.pitch))
    this.applyOrientation()
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.dragging && this.cueMove) {
      // Peeking is fine, but the instructions assume the guide view.
      this.dragging = false
      this.returnToGuideView()
    }
    this.dragging = false
    const start = this.pointerDownAt
    this.pointerDownAt = null
    if (!this.stickerTapCallback || !start) return
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y)
    if (moved > TAP_MOVE_THRESHOLD_PX) return
    const sticker = this.pickSticker(event.clientX, event.clientY)
    if (sticker) this.stickerTapCallback(sticker)
  }

  private readonly renderFrame = (): void => {
    this.updateDemo(performance.now())
    this.updateArrow()
    this.renderer.autoClear = true
    this.renderer.render(this.scene, this.camera)
    // Once turned, the arrow would read as "turn it again".
    if (this.arrow.visible && this.demoStep.phase !== 'after') {
      this.renderer.autoClear = false
      this.renderer.render(this.arrowScene, this.arrowCamera)
    }
    this.animationFrame = requestAnimationFrame(this.renderFrame)
  }
}
