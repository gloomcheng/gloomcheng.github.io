/*
 * The small seed beast that lives on the page. It stands on headings, walks
 * along them, jumps to the next one as the reader scrolls and naps when left
 * alone. It gets about by bouncing, and rolls when the way is long. Pointing at
 * one of the three doors makes it hop down, roll there along the ground and jump
 * up on the prop. While the page scrolls it rolls down or up along the side. With reduced motion it only sits still on the heading being read.
 * Positions are page coordinates, so it scrolls together with the text.
 */
import type { Beast3D } from './beast3d'
import { isCalm, onMotionChange } from './motion'

const PERCHES = '.results-lead h2, .door-prop, .section-title, .stage h3'
const HOP = 0.5 // seconds for one bounce, the length of the clip
/** Radius of the body in units of the model: the way covered per radian. */
const RADIUS = 3.9
const UNITS = 8.83 // width of the beast in units of the model
const ACTIONS_BEFORE_NAP = 7
const STORE = 'seed-sprite'

interface Spot {
  left: number
  right: number
  y: number
  width: number
  /** Leaning in from the side of the window, where there is no heading. */
  edge?: boolean
}

const sprite = document.querySelector<HTMLElement>('[data-sprite]')
const figure = sprite?.querySelector<HTMLElement>('[data-beast3d]')
const toggle = document.querySelector<HTMLButtonElement>('[data-sprite-toggle]')
const hero = document.querySelector<HTMLElement>('.site-hero')

if (sprite && figure && hero && toggle) {
  const perches = [...document.querySelectorAll<HTMLElement>(PERCHES)]
  let on = true
  try {
    if (localStorage.getItem(STORE) === 'off') on = false
  } catch {
    // Storage can be blocked; the sprite then simply starts awake.
  }

  let perch: HTMLElement | undefined
  let edge: Spot | undefined
  let x = 0
  let y = 0
  let body: Beast3D | undefined
  let grounded = false
  let out = false
  let busy = false
  let lifted = 0
  let wanted: HTMLElement | undefined
  /** Holding the crayon on the drawing stage. */
  let sketching = false
  let running = false
  let heading = 1
  let track = 0
  let actions = 0
  let timer = 0
  let frame = 0

  const small = () => Math.min(92, Math.max(54, window.innerWidth * 0.062))
  let width = small()
  const draw = (lift = 0, turn = 0) => {
    lifted = lift
    sprite.style.width = `${width}px`
    sprite.style.transform = `translate(${x}px, ${y - sprite.offsetHeight - lift}px)`
    figure.style.transform = turn ? `rotate(${turn}deg)` : ''
  }
  let turned = 0
  let righting = 0
  const show = (angle: number) => {
    turned = angle
    if (body) body.roll(angle)
    else figure.style.rotate = `${angle}rad`
  }
  const roll = (angle: number) => {
    cancelAnimationFrame(righting)
    show(angle)
  }
  /** What is left of a turn, the shorter way round. */
  const askew = () => turned - Math.round(turned / (2 * Math.PI)) * 2 * Math.PI
  /** Swing back the right way up; a new roll takes over from where it is. */
  const upright = () => {
    cancelAnimationFrame(righting)
    const from = askew()
    const start = performance.now()
    const swing = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 220))
      show(from * (1 - t) ** 2)
      if (t < 1) righting = requestAnimationFrame(swing)
    }
    swing(start)
  }
  /** How far the finger has taken it, without the limits of the window. */
  let travel = 0

  /** While the prop is still below the window, stand on the window's edge. */
  const standAt = (prop: HTMLElement, top: number) => {
    const floor = window.innerHeight - 14
    const door = prop.closest('article')?.getBoundingClientRect().top ?? top
    return top > floor && floor - door > 430 ? floor : top
  }

  /** The first line of a heading, as something to stand on. */
  const spotOn = (el: HTMLElement): Spot => {
    const stand = el.dataset.stand?.split(' ').map(Number)
    if (stand) {
      const box = el.getBoundingClientRect()
      const top = box.top + Number.parseFloat(getComputedStyle(el).paddingTop)
      const big = Math.min(140, Math.max(92, window.innerWidth * 0.094))
      const from = box.left + box.width * (stand[0] ?? 0)
      const to = box.left + box.width * (stand[1] ?? 1)
      const middle = (from + to - big) / 2
      return {
        left: Math.min(from, middle) + window.scrollX,
        right: Math.max(to - big, middle) + window.scrollX,
        y: standAt(el, top) + window.scrollY,
        width: big,
      }
    }
    const range = document.createRange()
    range.selectNodeContents(el)
    const line = [...range.getClientRects()].find((box) => box.width > 4)
    const box = line ?? el.getBoundingClientRect()
    const em = Number.parseFloat(getComputedStyle(el).fontSize)
    const middle = box.top + box.height / 2
    return {
      left: box.left + window.scrollX,
      right: Math.max(box.left, box.right - small()) + window.scrollX,
      y: middle - em * 0.46 + window.scrollY,
      width: small(),
    }
  }
  const edgeSpot = (): Spot => {
    const room = document.documentElement.clientWidth
    // Phones only have the page margin to spare; elsewhere all of it shows.
    const left = room - (room < 768 ? 16 : small() * 1.15)
    return {
      left,
      right: left,
      y: window.scrollY + window.innerHeight * (heading > 0 ? 0.8 : 0.35),
      width: small(),
      edge: true,
    }
  }
  const spot = () => (perch ? spotOn(perch) : (edge ?? edgeSpot()))
  const inView = (top: number) =>
    top > window.scrollY + width * 1.5 &&
    top < window.scrollY + window.innerHeight - 12
  const visible = () => perches.filter((el) => inView(spotOn(el).y))

  const animate = (
    ms: number,
    step: (t: number) => void,
    done: () => void,
  ) => {
    cancelAnimationFrame(frame)
    busy = true
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / ms))
      step(t)
      if (t < 1) {
        frame = requestAnimationFrame(tick)
      } else {
        busy = false
        done()
      }
    }
    frame = requestAnimationFrame(tick)
  }

  const plan = (ms = 500 + Math.random() * 1100) => {
    clearTimeout(timer)
    timer = window.setTimeout(act, ms)
  }
  /** Start the prop under the beast, and stop the others. */
  const playProp = (prop: HTMLElement | undefined) => {
    for (const door of document.querySelectorAll('.doors article')) {
      door.classList.toggle('is-playing', !!prop && door.contains(prop))
    }
  }
  const land = () => {
    playProp(perch)
    const onProp = !!perch?.dataset.stand
    if (onProp) body?.play('cheer', { times: 2 })
    else body?.play('idle')
    body?.face(onProp ? 0 : 14)
    draw(0, edge ? -16 : 0)
    follow(onProp ? 2100 : undefined)
  }
  const settle = () => {
    body?.play('idle')
    body?.face(14)
    draw(0, edge ? -16 : 0)
    follow()
  }

  /**
   * While scrolling: roll along the side in the direction of the scroll. The sprite is
   * fixed to the window meanwhile, so it does not shake against the page.
   */
  const run = () => {
    if (running) return
    running = true
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    busy = true
    playProp(undefined)
    perch = undefined
    edge = undefined
    x -= window.scrollX
    y -= lifted + window.scrollY
    track = y
    sprite.classList.remove('is-asleep')
    sprite.classList.add('is-running')
    grounded = false
    let before = performance.now()
    let last = travel
    roll(askew())
    body?.play('roll')
    body?.face(0)
    const step = (now: number) => {
      const seconds = Math.min(0.05, Math.max(0, (now - before) / 1000))
      before = now
      const room = document.documentElement.clientWidth
      const near = 1 - Math.exp(-seconds * 9)
      width += (small() - width) * near
      // Phones have no margin to spare, so it leans out of the window there.
      const inset = window.innerWidth < 768 ? 0.72 : 1.15
      x += (room - width * inset - x) * near
      y += (track - y) * near
      // Turns by as much as it has travelled, like a ball on the side wall.
      roll(turned - ((travel - last) * UNITS) / (width * RADIUS))
      last = travel
      draw()
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }
  const stopRunning = () => {
    if (!running) return
    running = false
    busy = false
    upright()
    cancelAnimationFrame(frame)
    x += window.scrollX
    y += window.scrollY - lifted
    sprite.classList.remove('is-running')
    draw()
  }

  /** Reduced motion: fade out, then sit at the new place without moving there. */
  const sit = (next: HTMLElement | undefined) => {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    stopRunning()
    busy = false
    grounded = false
    upright()
    playProp(undefined)
    perch = next
    edge = next ? undefined : edgeSpot()
    sprite.classList.remove('is-asleep')
    sprite.classList.add('is-home')
    timer = window.setTimeout(() => {
      if (!on || !out) return
      const place = spot()
      width = place.width
      x = place.left + (place.right - place.left) * 0.6
      y = place.y
      draw()
      sprite.classList.remove('is-home')
    }, 180)
  }

  interface Goal {
    x: number
    y: number
    width: number
  }
  /** One jump: crouch, fly in an arc, land. */
  const jump = (goal: Goal, done: () => void, spin = false) => {
    const from = { x, y, width }
    const gap = Math.hypot(goal.x - x, goal.y - y)
    const height = 46 + gap * 0.14
    const side = goal.x < x ? -1 : 1
    const ms = Math.min(1100, 560 + gap * 0.7)
    grounded = false
    body?.face(gap > 40 ? side * 48 : 0)
    body?.play('jump', { times: 1, speed: 833 / ms })
    animate(
      ms,
      (t) => {
        const fly = Math.min(1, Math.max(0, (t - 0.16) / 0.72))
        x = from.x + (goal.x - from.x) * fly
        y = from.y + (goal.y - from.y) * fly
        width = from.width + (goal.width - from.width) * fly
        draw(Math.sin(fly * Math.PI) * height, spin ? fly * 360 * side : 0)
      },
      done,
    )
  }
  /** Cover ground: a long way rolling, a short one in bounces. */
  const runTo = (to: number, speed: number, done: () => void) => {
    const from = x
    const far = Math.abs(to - from)
    const side = to < from ? -1 : 1
    if (far > width * 2.4) {
      // Whole turns only, so that it arrives the right way up.
      const round = (2 * Math.PI * RADIUS * width) / UNITS
      const angle = side * 2 * Math.PI * Math.max(1, Math.round(far / round))
      body?.face(0)
      body?.play('roll')
      const left = askew()
      roll(left)
      animate(
        (far / speed) * 1000,
        (t) => {
          const eased = t * t * (3 - 2 * t) * 0.5 + t * 0.5
          x = from + (to - from) * eased
          roll(left * (1 - eased) + angle * eased)
          draw()
        },
        () => {
          upright()
          done()
        },
      )
      return
    }
    const hops = Math.max(1, Math.round(far / (width * 0.8)))
    body?.face(side * 40)
    body?.play('hop', { restart: true })
    animate(
      hops * HOP * 1000,
      (t) => {
        const round = Math.min(t * hops, hops - 0.001)
        const air = Math.min(1, Math.max(0, ((round % 1) - 0.18) / 0.64))
        x = from + ((to - from) * (Math.floor(round) + air)) / hops
        draw(Math.sin(air * Math.PI) * width * 0.55)
      },
      done,
    )
  }

  /** Go and stand on something else. */
  const leap = (next: HTMLElement | undefined, spin = false) => {
    if (isCalm()) return sit(next)
    stopRunning()
    upright()
    sprite.classList.remove('is-asleep')
    clearTimeout(timer)
    y -= lifted
    lifted = 0
    playProp(undefined)
    perch = next
    edge = next ? undefined : edgeSpot()
    const place = spot()
    const top = window.scrollY - width
    const bottom = window.scrollY + window.innerHeight + width
    y = Math.min(bottom, Math.max(top, y))
    const goal = {
      x: place.left + Math.random() * (place.right - place.left),
      y: place.y,
      width: place.width,
    }
    const doors = next?.closest('.doors')?.getBoundingClientRect()
    const side = goal.x < x ? -1 : 1
    const far = Math.abs(goal.x - x)
    if (!doors || spin || far < 200) return jump(goal, land, spin)

    // To a prop: down to the ground, run in front of the others, jump up.
    const ground =
      Math.min(doors.bottom, window.innerHeight) - 8 + window.scrollY
    const run = () => {
      grounded = true
      const speed = Math.min(620, 340 + far * 0.22)
      runTo(goal.x - side * 70, speed, () => jump(goal, land))
    }
    if (grounded) return run()
    jump({ x: x + side * 60, y: ground, width: place.width }, run)
  }
  const walk = () => {
    const { left, right } = spot()
    let to = left + Math.random() * (right - left)
    if (Math.abs(to - x) < (right - left) * 0.3) {
      to = x - left > right - x ? left : right
    }
    if (Math.abs(to - x) < 12) return hop()
    // Along a heading it only bounces.
    const near = width * 2.4
    runTo(Math.min(x + near, Math.max(x - near, to)), 0, settle)
  }
  const hop = () => {
    body?.face(0)
    body?.play('cheer', { times: 2 })
    animate(
      1830,
      (t) =>
        draw(body ? 0 : Math.abs(Math.sin(t * 4 * Math.PI)) * width * 0.35),
      settle,
    )
  }

  function act() {
    if (!on || !out || busy || sketching || document.hidden || isCalm()) return
    actions += 1
    if (actions > ACTIONS_BEFORE_NAP) {
      sprite?.classList.add('is-asleep')
      body?.play('sleep')
      return
    }
    const others = visible().filter((el) => el !== perch)
    const pick = Math.random()
    if (!wanted && others.length > 0 && pick < 0.3) {
      leap(others[Math.floor(Math.random() * others.length)])
    } else if (perch && pick < 0.85) walk()
    else hop()
  }

  /** Come out of the big beast, keep up with the reader, or go back home. */
  function follow(rest?: number) {
    if (!on || !hero || !sprite || busy || sketching) return
    const bigBeast = hero.querySelector('.site-hero-beast')
    const home = bigBeast?.getBoundingClientRect()
    const away = window.scrollY > hero.offsetHeight * 0.35
    if (!away) {
      if (out) {
        out = false
        clearTimeout(timer)
        sprite.classList.add('is-home')
      }
      return
    }
    if (!out) {
      out = true
      actions = 0
      sprite.hidden = false
      sprite.classList.remove('is-home')
      x = (home ? home.left + home.width * 0.4 : 0) + window.scrollX
      y = (home ? home.top + home.height * 0.5 : 0) + window.scrollY
      leap(visible()[0])
      return
    }
    const here = spot().y
    const options = visible()
    if (wanted && perch !== wanted && options.includes(wanted)) {
      return leap(wanted)
    }
    // The prop has come into the window meanwhile: step onto it.
    if (perch?.dataset.stand && Math.abs(here - y) > 4 && inView(here)) {
      return leap(perch)
    }
    if (wanted && perch === wanted) return plan(rest)
    if (!inView(here) || (edge && options.length > 0)) {
      const middle = window.scrollY + window.innerHeight * 0.45
      options.sort(
        (a, b) => Math.abs(spotOn(a).y - middle) - Math.abs(spotOn(b).y - middle),
      )
      leap(options[0])
      return
    }
    plan(rest)
  }

  for (const door of document.querySelectorAll<HTMLElement>('.doors article')) {
    const prop = door.querySelector<HTMLElement>('.door-prop')
    if (!prop) continue
    const call = () => {
      wanted = prop
      actions = 0
      if (on && out && perch !== prop && inView(spotOn(prop).y)) leap(prop)
    }
    const release = () => {
      if (wanted === prop) wanted = undefined
    }
    door.addEventListener('pointerenter', call)
    door.addEventListener('pointerleave', release)
    door.addEventListener('focusin', call)
    door.addEventListener('focusout', release)
  }

  let waiting = 0
  let resting = 0
  let lastTop = window.scrollY
  let travelled = 0
  window.addEventListener(
    'scroll',
    () => {
      actions = 0
      const moved = window.scrollY - lastTop
      lastTop = window.scrollY
      if (on && out && !isCalm()) {
        travelled = travelled * moved < 0 ? moved : travelled + moved
        if (running || Math.abs(travelled) > 12) {
          heading = Math.sign(travelled)
          run()
          travel += moved * 0.5
          // Half a window of running for each window of scrolling.
          track = Math.min(
            window.innerHeight * 0.86,
            Math.max(window.innerHeight * 0.2, track + moved * 0.5),
          )
        }
        clearTimeout(resting)
        resting = window.setTimeout(() => {
          travelled = 0
          if (!running) return follow()
          stopRunning()
          if (window.scrollY <= hero.offsetHeight * 0.35) return follow()
          const options = visible()
          options.sort(
            (a, b) => Math.abs(spotOn(a).y - y) - Math.abs(spotOn(b).y - y),
          )
          leap(options[0])
        }, 170)
        return
      }
      if (waiting) return
      waiting = window.setTimeout(() => {
        waiting = 0
        if (sprite.classList.contains('is-asleep')) {
          sprite.classList.remove('is-asleep')
          body?.play('idle')
        }
        follow()
      }, 140)
    },
    { passive: true },
  )
  window.addEventListener('resize', () => {
    if (!out || busy) return
    if (edge) edge = edgeSpot()
    const { left, right, y: top } = spot()
    x = Math.min(right, Math.max(left, x))
    y = top
    width = spot().width
    draw(0, edge ? -16 : 0)
  })
  sprite.addEventListener('click', () => {
    if (busy || sketching) return
    actions = 0
    clearTimeout(timer)
    const others = visible().filter((el) => el !== perch)
    leap(others[Math.floor(Math.random() * others.length)] ?? perch, true)
  })
  // It stands just right of the crayon tip, and goes where the tip goes.
  document.addEventListener('seed-draw', (event) => {
    if (!on || !out || running || isCalm()) return
    const tip = (event as CustomEvent<{ x: number; y: number }>).detail
    const to = { x: tip.x + 4, y: tip.y + width * 0.3, width: small() }
    if (!sketching) {
      sketching = true
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      upright()
      playProp(undefined)
      perch = undefined
      edge = undefined
      sprite.classList.remove('is-asleep')
      jump(to, () => {
        body?.face(-40)
        body?.play('hop')
      })
    } else if (!busy) {
      x += (to.x - x) * 0.5
      y += (to.y - y) * 0.5
      draw()
    }
  })
  document.addEventListener('seed-draw-end', () => {
    if (!sketching) return
    sketching = false
    body?.face(0)
    body?.play('cheer', { times: 2 })
    // Admire the work for a moment before wandering off.
    clearTimeout(timer)
    timer = window.setTimeout(() => follow(), 2400)
  })
  onMotionChange(() => {
    actions = 0
    if (on && out) leap(visible()[0])
    else follow()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) follow()
  })

  const label = () => {
    toggle.textContent = on ? '讓種子獸休息' : '叫種子獸出來'
  }
  toggle.hidden = false
  toggle.addEventListener('click', () => {
    on = !on
    label()
    try {
      localStorage.setItem(STORE, on ? 'on' : 'off')
    } catch {
      // The choice then lasts for this visit only.
    }
    if (on) {
      out = false
      follow()
    } else {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      stopRunning()
      busy = false
      out = false
      sprite.hidden = true
    }
  })
  label()
  document.fonts.ready.then(() => follow())
  // Without WebGL the picture does the walking.
  import('./beast3d')
    .then(({ mountBeast }) => mountBeast(figure))
    .then((beast) => {
      body = beast
    })
    .catch(() => undefined)
}
