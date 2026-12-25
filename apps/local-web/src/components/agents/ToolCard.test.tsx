import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ToolCard, type TranscriptTool } from '@/components/agents/ToolCard'

afterEach(() => cleanup())

const edit: TranscriptTool = {
  id: 'call-1',
  runId: 'run-1',
  messageId: null,
  name: 'edit_file',
  status: 'completed',
  args: {
    path: 'cli/src/agent_server/routes/repositories.py',
    old_string: 'a\nb',
    new_string: 'a\nb\nc'
  },
  result: 'Edited repositories.py',
  startedAt: '2026-12-23T10:00:00Z',
  endedAt: '2026-12-23T10:00:01Z'
}

describe('ToolCard', () => {
  it('shows an edit as one line with its file and line counts', () => {
    render(<ToolCard tool={edit} />)
    expect(screen.getByText('Edited')).toBeTruthy()
    expect(screen.getByText('repositories.py')).toBeTruthy()
    expect(screen.getByText('+3')).toBeTruthy()
    expect(screen.getByText('-2')).toBeTruthy()
    // Arguments and output stay closed until asked for.
    expect(screen.queryByText('Edited repositories.py')).toBeNull()
  })

  it('opens the arguments and output on click', () => {
    render(<ToolCard tool={edit} />)
    fireEvent.click(screen.getByText('Edited'))
    expect(screen.getByText('Edited repositories.py')).toBeTruthy()
    expect(screen.getByText('edit_file')).toBeTruthy()
  })

  it('opens the touched file from its name', () => {
    const onOpenFile = vi.fn()
    render(<ToolCard tool={edit} onOpenFile={onOpenFile} />)
    fireEvent.click(screen.getByRole('link'))
    expect(onOpenFile).toHaveBeenCalledWith(
      'cli/src/agent_server/routes/repositories.py'
    )
  })

  it('marks a failed call and a running one', () => {
    const { rerender } = render(
      <ToolCard tool={{ ...edit, status: 'error' }} />
    )
    expect(screen.getByText('Failed')).toBeTruthy()
    rerender(
      <ToolCard
        tool={{ ...edit, name: 'execute', status: 'pending', args: { command: 'pytest' } }}
        isRunning
        onStop={vi.fn()}
      />
    )
    expect(screen.getByText('pytest')).toBeTruthy()
    expect(screen.getByText('Stop')).toBeTruthy()
    expect(document.querySelector('[data-terminal-chip]')).toBeTruthy()
  })
})
