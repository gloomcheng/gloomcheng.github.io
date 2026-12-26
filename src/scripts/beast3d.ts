/*
 * Draws the 3D seed beast into a [data-beast3d] element. The model comes from
 * assets/brand-source/seed-beast-3d and is loaded once for the whole page.
 * The element has the shape of the drawing (883 x 1197); the canvas is larger,
 * so a waving or rolling leaf is never cut off.
 */
import {
  AnimationMixer,
  type AnimationAction,
  DirectionalLight,
  Group,
  HemisphereLight,
  LoopOnce,
  LoopRepeat,
  MathUtils,
  Mesh,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { isCalm, onMotionChange } from './motion'

export type Move = 'idle' | 'hop' | 'roll' | 'jump' | 'cheer' | 'sleep'
export interface Beast3D {
  /** Without `times` the movement repeats; afterwards the beast stands idle. */
  play(
    move: Move,
    options?: { speed?: number; times?: number; restart?: boolean },
  ): void
  /** Turns the whole beast around its middle; clockwise for positive radians. */
  roll(angle: number): void
  /** Degrees: 0 looks at the reader, 90 to the right, 180 away. */
  face(yaw: number, pitch?: number): void
}

// What the canvas shows, in the same units, around the feet of the beast.
const VIEW = { left: -8, right: 8, bottom: -1.5, top: 16 }
const BOX = { left: -4.875, bottom: 0.08, width: 8.83, height: 11.97 }
const TILT = MathUtils.degToRad(7)
/** Height of the middle of the body above the ground, to roll around. */
const MIDDLE = 4
const MOST_PIXELS = 2_600_000

const model = new GLTFLoader().loadAsync(
  '/assets/brand/seed-beast-3d/seed-beast.glb',
)

export const mountBeast = async (host: HTMLElement): Promise<Beast3D> => {
  const { scene: source, animations } = await model
  const canvas = document.createElement('canvas')
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  const wide = VIEW.right - VIEW.left
  const high = VIEW.top - VIEW.bottom
  canvas.style.width = `${(wide / BOX.width) * 100}%`
  canvas.style.height = `${(high / BOX.height) * 100}%`
  canvas.style.left = `${((VIEW.left - BOX.left) / BOX.width) * 100}%`
  canvas.style.bottom = `${((VIEW.bottom - BOX.bottom) / BOX.height) * 100}%`

  const scene = new Scene()
  const beast = new Group()
  const body = clone(source)
  body.traverse((part) => {
    if (part instanceof Mesh) part.frustumCulled = false
  })
  body.position.y = -MIDDLE
  beast.add(body)
  beast.position.y = MIDDLE
  const key = new DirectionalLight(0xfff6ea, 2.1)
  key.position.set(-9, 15, 13)
  const fill = new DirectionalLight(0xffe2c8, 0.5)
  fill.position.set(12, 4, 11)
  const rim = new DirectionalLight(0xffffff, 1.1)
  rim.position.set(7, 11, -12)
  scene.add(beast, key, fill, rim, new HemisphereLight(0xfffaf0, 0xe8a070, 1.25))

  const camera = new OrthographicCamera(
    VIEW.left,
    VIEW.right,
    VIEW.top,
    VIEW.bottom,
    1,
    80,
  )
  camera.position.set(0, 40 * Math.sin(TILT), 40 * Math.cos(TILT))
  camera.rotation.x = -TILT

  const mixer = new AnimationMixer(body)
  const actions = new Map<string, AnimationAction>(
    animations.map((clip) => [clip.name, mixer.clipAction(clip)]),
  )
  let current: AnimationAction | undefined
  let yaw = 0
  let pitch = 0
  let turned = 0
  let seen = false
  let frame = 0
  let before = 0
  let pixels = 0

  const start: Beast3D['play'] = (move, { speed = 1, times, restart } = {}) => {
    const next = actions.get(move)
    if (!next) return
    next.timeScale = speed
    if (next === current && !times && !restart) return
    next.reset()
    next.timeScale = speed
    next.setLoop(times === 1 ? LoopOnce : LoopRepeat, times ?? Number.POSITIVE_INFINITY)
    next.clampWhenFinished = true
    next.play()
    if (current && current !== next) next.crossFadeFrom(current, 0.12, false)
    current = next
  }
  mixer.addEventListener('finished', ({ action }) => {
    if (action === current) start('idle')
  })

  const draw = () => renderer.render(scene, camera)
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick)
    const seconds = Math.min(0.05, Math.max(0, (now - before) / 1000))
    before = now
    if (!host.checkVisibility({ opacityProperty: true })) return
    const near = 1 - Math.exp(-seconds * 11)
    beast.rotation.y += (yaw - beast.rotation.y) * near
    beast.rotation.x += (pitch - beast.rotation.x) * near
    beast.rotation.z = -turned
    mixer.update(seconds)
    draw()
  }
  /** Moves only while it can be seen; without motion it is one still picture. */
  const wake = () => {
    cancelAnimationFrame(frame)
    if (isCalm()) {
      mixer.stopAllAction()
      current = undefined
      start('idle')
      mixer.update(0)
      beast.rotation.set(0, 0, 0)
      turned = 0
      draw()
    } else if (seen && !document.hidden) {
      before = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }
  const fit = () => {
    const width = host.offsetWidth * (wide / BOX.width)
    const height = host.offsetHeight * (high / BOX.height)
    if (width * height === 0) return
    const ratio = Math.min(
      window.devicePixelRatio,
      2,
      Math.sqrt(MOST_PIXELS / (width * height)),
    )
    const wanted = Math.round(width * ratio)
    // The small beast grows and shrinks while jumping: keep the larger canvas.
    if (wanted <= pixels && wanted > pixels * 0.3) return
    pixels = wanted
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    draw()
  }

  start('idle')
  mixer.update(0)
  fit()
  host.append(canvas)
  host.classList.add('is-3d')
  new ResizeObserver(fit).observe(host)
  new IntersectionObserver(
    ([entry]) => {
      seen = !!entry?.isIntersecting
      wake()
    },
    { rootMargin: '80px' },
  ).observe(host)
  document.addEventListener('visibilitychange', wake)
  onMotionChange(wake)

  return {
    play: (move, options) => {
      if (!isCalm()) start(move, options)
    },
    roll: (angle) => {
      turned = isCalm() ? 0 : angle
    },
    face: (toYaw, toPitch = 0) => {
      yaw = MathUtils.degToRad(toYaw)
      pitch = MathUtils.degToRad(toPitch)
    },
  }
}
