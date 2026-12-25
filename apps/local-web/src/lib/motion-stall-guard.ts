/**
 * The desktop webview can get stuck believing the page is hidden while the
 * window is focused and on screen. Its animation clock then stops: no
 * animation frames, and every CSS animation and transition stays at its
 * first frame. Menus open at opacity 0, closed menus never unmount, and
 * hover-only controls such as the tab close button never fade in.
 *
 * This guard asks for one animation frame per second. If a focused window
 * does not answer, it marks the document so CSS can skip animations and
 * transitions and apply the final state directly. The mark is removed as
 * soon as frames come back.
 */
export const MOTION_STALLED_CLASS = 'sandwalk-motion-stalled'

const CHECK_INTERVAL_MS = 1000

export function installMotionStallGuard(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {}
  }
  const root = document.documentElement
  let pending = false
  let raf = 0

  const onFrame = () => {
    pending = false
    root.classList.remove(MOTION_STALLED_CLASS)
  }

  const check = () => {
    // A frame requested a full interval ago never ran. Only a focused
    // window counts: a background window is allowed to pause.
    if (pending) {
      if (document.hasFocus()) root.classList.add(MOTION_STALLED_CLASS)
      return
    }
    pending = true
    raf = window.requestAnimationFrame(onFrame)
  }

  const timer = window.setInterval(check, CHECK_INTERVAL_MS)
  check()

  return () => {
    window.clearInterval(timer)
    window.cancelAnimationFrame(raf)
    root.classList.remove(MOTION_STALLED_CLASS)
  }
}
