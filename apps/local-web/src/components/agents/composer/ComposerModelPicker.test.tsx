import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ComposerModelPicker } from '@/components/agents/composer/ComposerModelPicker'
import type { ComposerModelOption } from '@/lib/composer-models'

const grok: ComposerModelOption = {
  provider: 'xai',
  model: 'grok-4.7',
  label: 'Grok 4.7',
  speed: 'xAI',
  supportsReasoningEffort: true,
  supportsReasoningFast: true,
  reasoningEffort: 'medium',
  reasoningFast: true,
  contextWindow: null
}

afterEach(() => cleanup())

describe('ComposerModelPicker trigger', () => {
  it('puts effort and Fast next to the model name', () => {
    render(
      <ComposerModelPicker
        modelOptions={[grok]}
        runtimeSettings={null}
        onModelSelect={async () => {}}
      />
    )
    const badge = screen.getByText('Medium Fast')
    expect(badge.className).toContain('text-[11px]')
    expect(screen.getByRole('button', { name: 'Grok 4.7 Medium Fast' })).toBeTruthy()
  })

  it('omits Fast when the toggle is off', () => {
    render(
      <ComposerModelPicker
        modelOptions={[{ ...grok, reasoningFast: false }]}
        runtimeSettings={null}
        onModelSelect={async () => {}}
      />
    )
    expect(screen.getByText('Medium')).toBeTruthy()
    expect(screen.queryByText('Medium Fast')).toBeNull()
  })
})
