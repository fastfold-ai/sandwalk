import { platformOS } from '@/lib/desktop'

export type ShortcutChord = {
  /** Command on Mac, Ctrl on Windows and Linux. */
  mod?: boolean
  ctrl?: boolean
  alt?: boolean
  shift?: boolean
  key?: string
}

/**
 * How a shortcut is written. Mac keeps the compact symbols. Windows and
 * Linux use the words, because ⌘ and ⌥ are not keys on those keyboards.
 */
function keyLabel(key: string, mac: boolean): string {
  if (key === 'Enter' || key === 'enter' || key === '↩') return mac ? '↩' : 'Enter'
  if (key.length === 1) return key.toUpperCase()
  return mac ? key : key.charAt(0).toUpperCase() + key.slice(1)
}

export function shortcutLabel(chord: ShortcutChord, os = platformOS()): string {
  const mac = os === 'macos'
  if (mac) {
    let symbols = ''
    if (chord.ctrl) symbols += '⌃'
    if (chord.alt) symbols += '⌥'
    if (chord.shift) symbols += '⇧'
    if (chord.mod) symbols += '⌘'
    return chord.key ? symbols + keyLabel(chord.key, true) : symbols
  }
  const parts: string[] = []
  if (chord.mod || chord.ctrl) parts.push('Ctrl')
  if (chord.alt) parts.push('Alt')
  if (chord.shift) parts.push('Shift')
  if (chord.key) parts.push(keyLabel(chord.key, false))
  return parts.join('+')
}
