import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  installMotionStallGuard,
  MOTION_STALLED_CLASS
} from './motion-stall-guard'

describe('installMotionStallGuard', () => {
  let frames: FrameRequestCallback[] = []
  let focused = true
  let uninstall: () => void = () => {}

  const stalled = () =>
    document.documentElement.classList.contains(MOTION_STALLED_CLASS)
  const runFrames = () => {
    const queued = frames
    frames = []
    for (const frame of queued) frame(0)
  }

  beforeEach(() => {
    vi.useFakeTimers()
    frames = []
    focused = true
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
      frames.push(callback)
      return frames.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    vi.spyOn(document, 'hasFocus').mockImplementation(() => focused)
  })

  afterEach(() => {
    uninstall()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('stays clear while frames keep arriving', () => {
    uninstall = installMotionStallGuard()
    for (let i = 0; i < 5; i += 1) {
      runFrames()
      vi.advanceTimersByTime(1000)
    }
    expect(stalled()).toBe(false)
  })

  it('marks the document when a focused window gets no frames', () => {
    uninstall = installMotionStallGuard()
    vi.advanceTimersByTime(1000)
    expect(stalled()).toBe(true)
  })

  it('ignores a window that is not focused', () => {
    focused = false
    uninstall = installMotionStallGuard()
    vi.advanceTimersByTime(3000)
    expect(stalled()).toBe(false)
  })

  it('clears the mark when frames come back', () => {
    uninstall = installMotionStallGuard()
    vi.advanceTimersByTime(1000)
    expect(stalled()).toBe(true)
    runFrames()
    expect(stalled()).toBe(false)
  })

  it('removes the mark on uninstall', () => {
    uninstall = installMotionStallGuard()
    vi.advanceTimersByTime(1000)
    uninstall()
    expect(stalled()).toBe(false)
  })
})
