import { describe, expect, it } from 'vitest'

import { shortcutLabel } from './shortcut-label'

describe('shortcutLabel', () => {
  it('uses Mac symbols', () => {
    expect(shortcutLabel({ mod: true, key: 'N' }, 'macos')).toBe('⌘N')
    expect(shortcutLabel({ mod: true, shift: true, key: 'A' }, 'macos')).toBe('⇧⌘A')
    expect(shortcutLabel({ mod: true, alt: true, key: 'U' }, 'macos')).toBe('⌥⌘U')
    expect(shortcutLabel({ mod: true, key: 'Enter' }, 'macos')).toBe('⌘↩')
    expect(shortcutLabel({ shift: true, key: 'Tab' }, 'macos')).toBe('⇧Tab')
  })

  it('uses words on Windows and Linux', () => {
    expect(shortcutLabel({ mod: true, key: 'N' }, 'windows')).toBe('Ctrl+N')
    expect(shortcutLabel({ mod: true, shift: true, key: 'A' }, 'windows')).toBe(
      'Ctrl+Shift+A'
    )
    expect(shortcutLabel({ mod: true, alt: true, key: 'U' }, 'linux')).toBe(
      'Ctrl+Alt+U'
    )
    expect(shortcutLabel({ shift: true, key: 'Tab' }, 'windows')).toBe('Shift+Tab')
  })
})
