import { Minus, Square, X } from 'lucide-react'

import { closeWindow, minimizeWindow, platformOS, toggleMaximize } from '@/lib/desktop'

/**
 * Windows has no overlay title bar. Tauri's guide removes the native caption
 * with `decorations: false`, so minimize, maximize, and close live here.
 */
export function WindowsCaptionButtons() {
  if (platformOS() !== 'windows') return null
  return (
    <div className="sandwalk-win-caption" data-no-window-drag>
      <button type="button" aria-label="Minimize" onClick={() => void minimizeWindow()}>
        <Minus />
      </button>
      <button
        type="button"
        aria-label="Maximize"
        onClick={() => void toggleMaximize()}
      >
        <Square />
      </button>
      <button
        type="button"
        className="sandwalk-win-caption-close"
        aria-label="Close"
        onClick={() => void closeWindow()}
      >
        <X />
      </button>
    </div>
  )
}
