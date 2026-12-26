/*
 * The seed beast draws itself the way a child would: a wobbly crayon outline,
 * a scribbled filling, a big leaf. No legs. Drawn stroke by stroke on the
 * 900 x 520 drawing stage, telling the page where the crayon is so that the
 * roaming beast can hold it.
 */
type Point = [number, number]
interface Stroke {
  color: string
  width: number
  points: Point[]
}

const ORANGE = '#ff650f'
const TEAL = '#006a78'
const SPEED = 1500 // canvas pixels per second

const wobble = (i: number) => Math.sin(i * 2.3) * 4 + Math.sin(i * 0.7) * 3
/** A hand-drawn ring that does not quite close where it began. */
const ring = (cx: number, cy: number, rx: number, ry: number): Point[] =>
  Array.from({ length: 49 }, (_, i) => {
    const a = -1.3 + (i / 44) * Math.PI * 2
    return [
      cx + (rx + wobble(i)) * Math.cos(a),
      cy + (ry + wobble(i + 9)) * Math.sin(a),
    ]
  })
/** Back and forth across an ellipse, like colouring it in. */
const scribble = (cx: number, cy: number, rx: number, ry: number): Point[] => {
  const rows = 11
  return Array.from({ length: rows }, (_, i) => {
    const y = -ry + ((i + 0.5) * 2 * ry) / rows
    const half = rx * Math.sqrt(1 - (y / ry) ** 2)
    const side = i % 2 ? 1 : -1
    return [cx + side * half + wobble(i), cy + y + wobble(i + 4)] as Point
  })
}

const STROKES: Stroke[] = [
  { color: ORANGE, width: 40, points: scribble(450, 318, 140, 138) },
  { color: ORANGE, width: 16, points: ring(450, 318, 152, 146) },
  // the little hand
  { color: ORANGE, width: 36, points: ring(292, 372, 20, 15) },
  // the leaf: stem, then the blade scribbled full
  {
    color: TEAL,
    width: 24,
    points: [
      [505, 178],
      [520, 140],
      [505, 105],
    ],
  },
  { color: TEAL, width: 30, points: scribble(420, 92, 82, 36) },
  { color: TEAL, width: 14, points: ring(420, 92, 92, 44) },
  // eyes and a smile
  { color: TEAL, width: 18, points: ring(398, 300, 9, 14) },
  { color: TEAL, width: 18, points: ring(502, 296, 9, 14) },
  {
    color: TEAL,
    width: 13,
    points: [
      [422, 345],
      [436, 362],
      [452, 367],
      [468, 360],
      [480, 342],
    ],
  },
]

const tell = (name: string, detail?: { x: number; y: number }) =>
  document.dispatchEvent(new CustomEvent(name, { detail }))

/** Returns a function that stops the drawing where it is. */
export const drawSelf = (
  canvas: HTMLCanvasElement,
  pen: CanvasRenderingContext2D,
  still: boolean,
  done: () => void,
) => {
  pen.lineCap = 'round'
  pen.lineJoin = 'round'
  const segment = (stroke: Stroke, from: Point, to: Point) => {
    pen.strokeStyle = stroke.color
    pen.lineWidth = stroke.width
    pen.beginPath()
    pen.moveTo(...from)
    pen.lineTo(...to)
    pen.stroke()
  }
  const parts = STROKES.flatMap((stroke) =>
    stroke.points.slice(1).map((to, i) => {
      const from = stroke.points[i] as Point
      return { stroke, from, to, long: Math.hypot(to[0] - from[0], to[1] - from[1]) }
    }),
  )
  if (still) {
    for (const part of parts) segment(part.stroke, part.from, part.to)
    done()
    return () => {}
  }

  const at = ([x, y]: Point) => {
    const box = canvas.getBoundingClientRect()
    return {
      x: box.left + window.scrollX + (x / canvas.width) * box.width,
      y: box.top + window.scrollY + (y / canvas.height) * box.height,
    }
  }
  let frame = 0
  let index = 0
  let spent = 0
  let before = 0
  const tick = (now: number) => {
    let reach = Math.min(0.05, Math.max(0, (now - before) / 1000)) * SPEED
    before = now
    let tip: Point | undefined
    while (reach > 0 && index < parts.length) {
      const part = parts[index]
      if (!part) break
      const start = spent / (part.long || 1)
      const step = Math.min(reach, part.long - spent)
      spent += step
      reach -= step
      const end = spent / (part.long || 1)
      const point = (t: number): Point => [
        part.from[0] + (part.to[0] - part.from[0]) * t,
        part.from[1] + (part.to[1] - part.from[1]) * t,
      ]
      tip = point(end)
      segment(part.stroke, point(start), tip)
      if (spent >= part.long) {
        index += 1
        spent = 0
      }
    }
    if (tip) tell('seed-draw', at(tip))
    if (index < parts.length) {
      frame = requestAnimationFrame(tick)
      return
    }
    tell('seed-draw-end')
    done()
  }
  // Give the beast time to jump over and take the crayon.
  tell('seed-draw', at(STROKES[0]?.points[0] as Point))
  const wait = window.setTimeout(() => {
    before = performance.now()
    frame = requestAnimationFrame(tick)
  }, 1000)
  return () => {
    clearTimeout(wait)
    cancelAnimationFrame(frame)
    tell('seed-draw-end')
  }
}
