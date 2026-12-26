/* The two large beasts: they look at the pointer and cheer when poked. */
import { isCalm } from './motion'

const mount = async (button: HTMLElement) => {
  const host = button.querySelector<HTMLElement>('[data-beast3d]')
  if (!host) return
  const { mountBeast } = await import('./beast3d')
  const beast = await mountBeast(host)
  window.addEventListener(
    'pointermove',
    (event) => {
      if (isCalm()) return
      const box = host.getBoundingClientRect()
      const dx = (event.clientX - box.left - box.width / 2) / window.innerWidth
      const dy = (event.clientY - box.top - box.height / 2) / window.innerHeight
      beast.face(
        Math.max(-1, Math.min(1, dx * 1.6)) * 48,
        Math.max(-1, Math.min(1, dy * 1.6)) * 9,
      )
    },
    { passive: true },
  )
  button.addEventListener('click', () => beast.play('cheer', { times: 2 }))
  // Bounces for as long as the page is moving.
  let resting = 0
  window.addEventListener(
    'scroll',
    () => {
      beast.play('hop')
      clearTimeout(resting)
      resting = window.setTimeout(() => beast.play('idle'), 220)
    },
    { passive: true },
  )
}

for (const button of document.querySelectorAll<HTMLElement>('[data-beast]')) {
  // Without WebGL the picture stays.
  mount(button).catch(() => undefined)
}
