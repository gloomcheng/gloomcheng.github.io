/*
 * A small seed beast that lives on the page. It stands on headings, walks along
 * them, jumps to the next one as the reader scrolls and naps when left alone.
 * On phones it runs down or up the side with the finger, then hops on again.
 * It grows on the props in the three doors and goes to the one being pointed at.
 * With reduced motion it only sits still on the heading being read.
 * Positions are page coordinates, so it scrolls together with the text.
 */
const PERCHES = '.results-lead h2, .door-prop, .section-title, .stage h3'
const WALK = 150 // px per second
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
const drawing = sprite?.querySelector('svg')
const toggle = document.querySelector<HTMLButtonElement>('[data-sprite-toggle]')
const hero = document.querySelector<HTMLElement>('.site-hero')
const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

if (sprite && drawing && hero && toggle) {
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
  let facing = 1
  let out = false
  let busy = false
  let lifted = 0
  let wanted: HTMLElement | undefined
  let running = false
  let heading = 1
  let track = 0
  let actions = 0
  let timer = 0
  let frame = 0

  const small = () => Math.min(68, Math.max(42, window.innerWidth * 0.046))
  let width = small()
  const draw = (lift = 0, squash = 0, turn = 0) => {
    lifted = lift
    sprite.style.width = `${width}px`
    sprite.style.transform = `translate(${x}px, ${y - sprite.offsetHeight - lift}px)`
    drawing.style.transform = `rotate(${turn}deg) scale(${facing * (1 + squash)}, ${1 - squash})`
  }

  /** The first line of a heading, as something to stand on. */
  const spotOn = (el: HTMLElement): Spot => {
    const stand = el.dataset.stand?.split(' ').map(Number)
    if (stand) {
      const box = el.getBoundingClientRect()
      const top = box.top + Number.parseFloat(getComputedStyle(el).paddingTop)
      const big = small() * (window.innerWidth < 768 ? 2.1 : 2)
      const from = box.left + box.width * (stand[0] ?? 0)
      const to = box.left + box.width * (stand[1] ?? 1)
      const middle = (from + to - big) / 2
      return {
        left: Math.min(from, middle) + window.scrollX,
        right: Math.max(to - big, middle) + window.scrollX,
        y: top + window.scrollY,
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
    // Phones only have the page margin to spare.
    const left = room - (room < 768 ? 16 : small() * 0.55)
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
  const play = (prop: HTMLElement | undefined) => {
    for (const door of document.querySelectorAll('.doors article')) {
      door.classList.toggle('is-playing', !!prop && door.contains(prop))
    }
  }
  const land = () => {
    play(perch)
    animate(180, (t) => draw(0, Math.sin(t * Math.PI) * 0.16), settle)
  }
  const settle = () => {
    draw(0, 0, edge ? -16 : 0)
    follow()
  }

  /**
   * Phones: run along the side in the direction of the scroll. The sprite is
   * fixed to the window meanwhile, so it does not shake against the page.
   */
  const run = () => {
    if (running) return
    running = true
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    busy = true
    play(undefined)
    perch = undefined
    edge = undefined
    x -= window.scrollX
    y -= lifted + window.scrollY
    track = y
    sprite.classList.remove('is-asleep')
    sprite.classList.add('is-running')
    let before = performance.now()
    const step = (now: number) => {
      const seconds = Math.min(0.05, Math.max(0, (now - before) / 1000))
      before = now
      const room = document.documentElement.clientWidth
      const near = 1 - Math.exp(-seconds * 9)
      width += (small() - width) * near
      x += (room - width * 0.72 - x) * near
      y += (track - y) * near
      facing = -1
      const beat = Math.abs(Math.sin(now / 85))
      draw(beat * width * 0.22, 0.1 - beat * 0.18, heading * -12)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }
  const stopRunning = () => {
    if (!running) return
    running = false
    busy = false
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
      facing = 1
      draw()
      sprite.classList.remove('is-home')
    }, 180)
  }

  const leap = (next: HTMLElement | undefined, spin = false) => {
    if (calm.matches) return sit(next)
    stopRunning()
    sprite.classList.remove('is-asleep')
    clearTimeout(timer)
    y -= lifted
    play(undefined)
    perch = next
    edge = next ? undefined : edgeSpot()
    const goal = spot()
    const top = window.scrollY - width
    const bottom = window.scrollY + window.innerHeight + width
    const from = { x, y: Math.min(bottom, Math.max(top, y)), width }
    const to = {
      x: goal.left + Math.random() * (goal.right - goal.left),
      y: goal.y,
    }
    const gap = Math.hypot(to.x - from.x, to.y - from.y)
    const height = 50 + gap * 0.16
    facing = to.x < from.x ? -1 : 1
    animate(
      Math.min(950, 420 + gap * 0.6),
      (t) => {
        x = from.x + (to.x - from.x) * t
        y = from.y + (to.y - from.y) * t
        width = from.width + (goal.width - from.width) * t
        draw(
          Math.sin(t * Math.PI) * height,
          -Math.sin(t * Math.PI) * 0.1,
          spin ? t * 360 * facing : Math.sin(t * Math.PI) * 14 * facing,
        )
      },
      land,
    )
  }
  const walk = () => {
    const { left, right } = spot()
    const from = x
    let to = left + Math.random() * (right - left)
    if (Math.abs(to - from) < (right - left) * 0.3) {
      to = from - left > right - from ? left : right
    }
    const far = Math.abs(to - from)
    if (far < 12) return hop()
    facing = to < from ? -1 : 1
    const steps = Math.max(1, Math.round(far / 34))
    animate(
      (far / WALK) * 1000,
      (t) => {
        x = from + (to - from) * t
        const beat = Math.abs(Math.sin(t * steps * Math.PI))
        draw(beat * width * 0.2, 0.08 - beat * 0.14, facing * 5)
      },
      settle,
    )
  }
  const hop = () =>
    animate(
      520,
      (t) => {
        const beat = Math.abs(Math.sin(t * 2 * Math.PI))
        draw(beat * width * 0.35, 0.1 - beat * 0.18)
      },
      settle,
    )

  function act() {
    if (!on || !out || busy || document.hidden || calm.matches) return
    actions += 1
    if (actions > ACTIONS_BEFORE_NAP) {
      sprite?.classList.add('is-asleep')
      draw(0, 0.1, 8)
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
  function follow() {
    if (!on || !hero || !sprite || busy) return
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
    if (wanted && perch === wanted) return plan()
    if (!inView(here) || (edge && options.length > 0)) {
      const middle = window.scrollY + window.innerHeight * 0.45
      options.sort(
        (a, b) => Math.abs(spotOn(a).y - middle) - Math.abs(spotOn(b).y - middle),
      )
      leap(options[0])
      return
    }
    plan()
  }

  for (const door of document.querySelectorAll<HTMLElement>('.doors article')) {
    const prop = door.querySelector<HTMLElement>('.door-prop')
    if (!prop) continue
    const call = () => {
      wanted = prop
      actions = 0
      if (on && out && perch !== prop) leap(prop)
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
      if (on && out && !calm.matches && window.innerWidth < 768) {
        travelled = travelled * moved < 0 ? moved : travelled + moved
        if (Math.abs(travelled) > 36) {
          heading = Math.sign(travelled)
          run()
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
          draw()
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
    draw(0, 0, edge ? -16 : 0)
  })
  sprite.addEventListener('click', () => {
    if (busy) return
    actions = 0
    clearTimeout(timer)
    const others = visible().filter((el) => el !== perch)
    leap(others[Math.floor(Math.random() * others.length)] ?? perch, true)
  })
  calm.addEventListener('change', () => {
    if (on && out) leap(visible()[0])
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
  document.fonts.ready.then(follow)
}
