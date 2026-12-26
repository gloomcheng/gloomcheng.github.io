/* One place that knows whether the page may move. */
const root = document.documentElement
const device = window.matchMedia('(prefers-reduced-motion: reduce)')

export const isCalm = () => root.dataset.motion !== 'on'

export const onMotionChange = (listener: () => void) =>
  document.addEventListener('motionchange', listener)

const buttons = [
  ...document.querySelectorAll<HTMLButtonElement>('[data-motion-toggle]'),
]
const show = () => {
  for (const button of buttons) {
    button.textContent = isCalm()
      ? (button.dataset.start ?? '')
      : (button.dataset.stop ?? '')
    // The one in the opening is only needed where the device asks for less motion.
    button.hidden = button.hasAttribute('data-only-reduced') && !device.matches
  }
}
const set = (motion: string) => {
  root.dataset.motion = motion
  show()
  document.dispatchEvent(new Event('motionchange'))
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    const motion = isCalm() ? 'on' : 'off'
    try {
      localStorage.setItem('motion', motion)
    } catch {
      // The choice then lasts for this visit only.
    }
    set(motion)
  })
}
device.addEventListener('change', () => {
  let chosen: string | null = null
  try {
    chosen = localStorage.getItem('motion')
  } catch {
    // Follow the device.
  }
  if (!chosen) set(device.matches ? 'off' : 'on')
})
show()
