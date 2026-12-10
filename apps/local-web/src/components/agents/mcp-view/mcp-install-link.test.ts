import { describe, expect, it } from 'vitest'

import { parseMcpInstallLink } from './mcp-install-link'

describe('parseMcpInstallLink', () => {
  it('reads a Fastfold install link', () => {
    expect(
      parseMcpInstallLink('?install=1&name=Fastfold&url=https%3A%2F%2Fmcp.fastfold.ai')
    ).toEqual({ name: 'Fastfold', url: 'https://mcp.fastfold.ai' })
  })

  it('ignores a plain MCP page open', () => {
    expect(parseMcpInstallLink('')).toBeNull()
    expect(parseMcpInstallLink('?install=1&url=http://mcp.fastfold.ai')).toBeNull()
  })
})
