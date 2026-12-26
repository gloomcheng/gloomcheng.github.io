const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

/* Booking demo: show "before" first, then switch once when it comes into view. */
const booking = document.querySelector<HTMLElement>('[data-booking]')
const before = booking?.querySelector<HTMLInputElement>('[value="before"]')
const after = booking?.querySelector<HTMLInputElement>('[value="after"]')
if (booking && before && after && !calm.matches) {
  let touched = false
  before.checked = true
  booking.addEventListener('change', () => {
    touched = true
  })
  const watcher = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return
      watcher.disconnect()
      window.setTimeout(() => {
        if (!touched) after.checked = true
      }, 1100)
    },
    { threshold: 0.7 },
  )
  watcher.observe(booking)
}

/* Drawing stage: the visitor's drawing gets eyes and hops around. */
const stage = document.querySelector<HTMLElement>('[data-stage]')
const canvas = stage?.querySelector('canvas')
const pen = canvas?.getContext('2d', { willReadFrequently: true })
if (stage && canvas && pen) {
  const wake = stage.querySelector<HTMLButtonElement>('[data-wake]')
  const actor = stage.querySelector<HTMLElement>('[data-actor]')
  const hint = stage.querySelector<HTMLElement>('[data-hint]')
  let last: [number, number] | undefined
  let empty = true

  const point = (event: PointerEvent): [number, number] => {
    const box = canvas.getBoundingClientRect()
    return [
      ((event.clientX - box.left) / box.width) * canvas.width,
      ((event.clientY - box.top) / box.height) * canvas.height,
    ]
  }
  const prepare = () => {
    const color = stage.querySelector<HTMLInputElement>('[name="ink"]:checked')
    pen.strokeStyle = color?.value ?? '#ff650f'
    pen.fillStyle = pen.strokeStyle
    pen.lineCap = 'round'
    pen.lineJoin = 'round'
    pen.lineWidth = 30
  }
  const started = () => {
    empty = false
    if (wake) wake.disabled = false
    if (hint) hint.hidden = true
  }
  const reset = () => {
    pen.clearRect(0, 0, canvas.width, canvas.height)
    empty = true
    canvas.hidden = false
    if (actor) actor.replaceChildren()
    if (wake) wake.disabled = true
    if (hint) hint.hidden = false
  }

  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId)
    prepare()
    last = point(event)
    pen.beginPath()
    pen.arc(last[0], last[1], 15, 0, Math.PI * 2)
    pen.fill()
    started()
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!last) return
    const next = point(event)
    pen.beginPath()
    pen.moveTo(...last)
    pen.lineTo(...next)
    pen.stroke()
    last = next
  })
  for (const name of ['pointerup', 'pointercancel'] as const) {
    canvas.addEventListener(name, () => {
      last = undefined
    })
  }

  stage.querySelector('[data-reset]')?.addEventListener('click', reset)
  stage.querySelector('[data-example]')?.addEventListener('click', () => {
    reset()
    prepare()
    const cx = canvas.width / 2
    pen.beginPath()
    pen.ellipse(cx, 300, 135, 115, 0, 0, Math.PI * 2)
    pen.fill()
    pen.beginPath()
    pen.moveTo(cx - 70, 215)
    pen.lineTo(cx - 105, 110)
    pen.moveTo(cx + 70, 215)
    pen.lineTo(cx + 105, 110)
    pen.moveTo(cx - 60, 390)
    pen.lineTo(cx - 60, 440)
    pen.moveTo(cx + 60, 390)
    pen.lineTo(cx + 60, 440)
    pen.stroke()
    started()
  })

  wake?.addEventListener('click', () => {
    if (empty || !actor) return
    const { width, height } = canvas
    const { data } = pen.getImageData(0, 0, width, height)
    let [left, top, right, bottom] = [width, height, 0, 0]
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        if ((data[(y * width + x) * 4 + 3] ?? 0) < 40) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
    const [w, h] = [right - left + 2, bottom - top + 2]
    const copy = document.createElement('canvas')
    copy.width = w
    copy.height = h
    const ink = copy.getContext('2d')
    if (!ink) return
    ink.drawImage(canvas, left, top, w, h, 0, 0, w, h)
    const eye = Math.max(13, Math.min(w, h) * 0.1)
    for (const side of [-1, 1]) {
      const x = w / 2 + side * eye * 1.7
      const y = h * 0.45
      ink.fillStyle = '#fff'
      ink.beginPath()
      ink.arc(x, y, eye * 1.35, 0, Math.PI * 2)
      ink.fill()
      ink.fillStyle = '#101820'
      ink.beginPath()
      ink.arc(x, y, eye * 0.8, 0, Math.PI * 2)
      ink.fill()
    }
    copy.style.left = `${(left / width) * 100}%`
    copy.style.width = `${(w / width) * 100}%`
    canvas.hidden = true
    actor.replaceChildren(copy)
    if (wake) wake.disabled = true
    if (calm.matches) return
    const room = (Math.min(left, width - right) / w) * 100
    const step = Math.min(70, room)
    copy.animate(
      [0, -1, 0, 1, 0].flatMap((side, index, all) => {
        const next = all[index + 1]
        const land = {
          transform: `translate(${side * step}%, 0) scale(1.08, .88)`,
        }
        if (next === undefined) return [land]
        return [
          land,
          {
            transform: `translate(${((side + next) / 2) * step}%, -28%) rotate(${(next - side) * 8}deg)`,
          },
        ]
      }),
      { duration: 3200, iterations: 3, easing: 'ease-in-out' },
    )
  })
}
