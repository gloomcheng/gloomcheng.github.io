import { isCalm, onMotionChange } from './motion'

for (const beast of document.querySelectorAll<HTMLElement>('[data-beast]')) {
  const eyes = beast.querySelector<SVGGElement>('.beast-eyes')
  const drawing = beast.querySelector('svg')

  window.addEventListener(
    'pointermove',
    (event) => {
      if (isCalm() || !eyes) return
      const box = beast.getBoundingClientRect()
      const dx = event.clientX - (box.left + box.width / 2)
      const dy = event.clientY - (box.top + box.height * 0.56)
      const reach = Math.min(1, Math.hypot(dx, dy) / 400)
      const angle = Math.atan2(dy, dx)
      eyes.style.transform = `translate(${Math.cos(angle) * reach * 26}px, ${Math.sin(angle) * reach * 20}px)`
    },
    { passive: true },
  )

  const jump = () => {
    if (isCalm()) {
      if (eyes) eyes.style.transform = ''
      return
    }
    drawing?.animate(
      [
        { transform: 'none' },
        { transform: 'scale(1.08, .86)', offset: 0.2 },
        { transform: 'translateY(-13%) scale(.95, 1.06)', offset: 0.5 },
        { transform: 'scale(1.05, .92)', offset: 0.8 },
        { transform: 'none' },
      ],
      { duration: 620, easing: 'ease-out' },
    )
    eyes?.animate(
      [{ scale: '1 1' }, { scale: '1 .08' }, { scale: '1 1' }],
      { duration: 240 },
    )
  }
  beast.addEventListener('click', jump)
  onMotionChange(jump)
}
