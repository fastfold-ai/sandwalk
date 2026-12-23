import { describe, expect, it } from 'vitest'

import { codingFeaturesEnabled, isLocalhostUrl, parseUnifiedDiff } from './coding-features'

describe('coding features', () => {
  it('reads the health capability', () => {
    expect(codingFeaturesEnabled({ codingFeatures: true })).toBe(true)
    expect(codingFeaturesEnabled({ codingFeatures: false })).toBe(false)
  })

  it('parses a unified diff into files and line kinds', () => {
    const files = parseUnifiedDiff(
      ['diff --git a/README.md b/README.md', '@@ -1 +1,2 @@', ' # demo', '+change'].join('\n')
    )
    expect(files).toHaveLength(1)
    expect(files[0]?.path).toBe('README.md')
    expect(files[0]?.lines.some(line => line.kind === 'add' && line.text === 'change')).toBe(true)
  })

  it('detects localhost urls', () => {
    expect(isLocalhostUrl('http://localhost:5173/')).toBe(true)
    expect(isLocalhostUrl('https://example.com')).toBe(false)
  })
})
