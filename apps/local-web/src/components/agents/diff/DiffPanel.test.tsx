import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DiffPanel } from '@/components/agents/diff/DiffPanel'

afterEach(() => {
  cleanup()
})

const COMMITS = [
  {
    sha: 'c3',
    short: 'c3',
    subject: 'Add docs',
    time: 3,
    added: 10,
    removed: 1
  },
  {
    sha: 'c2',
    short: 'c2',
    subject: 'Fix parser',
    time: 2,
    added: 4,
    removed: 2
  },
  { sha: 'c1', short: 'c1', subject: 'Start', time: 1, added: 7, removed: 0 }
]

function diffFor(path: string) {
  return `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1,2 @@\n one\n+two\n`
}

function makeClient() {
  return {
    gitStatus: vi.fn().mockResolvedValue({ branch: 'main', files: [] }),
    gitDiff: vi.fn().mockImplementation(async (_id: string, scope: string) => ({
      diff: diffFor(`${scope}.txt`),
      scope
    })),
    gitCommits: vi.fn().mockResolvedValue({ commits: COMMITS }),
    gitCommitsDiff: vi
      .fn()
      .mockImplementation(async (_id: string, shas: string[]) => ({
        diff: diffFor(`commits-${shas.join('-') || 'none'}.txt`),
        scope: 'commits'
      }))
  } as unknown as LocalAgentClient & Record<string, ReturnType<typeof vi.fn>>
}

describe('DiffPanel scopes', () => {
  it('lists every scope with an icon and loads the one picked', async () => {
    const client = makeClient()
    render(<DiffPanel client={client} sessionId="s1" />)
    await screen.findByText('uncommitted.txt')

    fireEvent.click(screen.getByRole('button', { name: 'Changes scope' }))
    const menu = document.querySelector('[data-diff-scope-menu]')!
    for (const label of [
      'Last agent turn',
      'Uncommitted',
      'Staged',
      'Unstaged',
      'All changes on branch',
      'Commits'
    ]) {
      const row = screen.getByRole(
        label === 'Commits' ? 'menuitem' : 'menuitemradio',
        {
          name: new RegExp(label)
        }
      )
      expect(row.querySelector('svg')).toBeTruthy()
    }
    // Solid menu: nothing behind it shows through.
    expect(menu.className).toContain('bg-popover')
    expect(menu.className).not.toContain('glass')

    fireEvent.click(screen.getByRole('menuitemradio', { name: /Staged/ }))
    await screen.findByText('staged.txt')
    expect(client.gitDiff).toHaveBeenLastCalledWith('s1', 'staged')
  })

  it('opens the commit list on hover, all picked, and narrows to one commit', async () => {
    const client = makeClient()
    render(<DiffPanel client={client} sessionId="s1" />)
    await screen.findByText('uncommitted.txt')

    fireEvent.click(screen.getByRole('button', { name: 'Changes scope' }))
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: /Commits/ }))
    const all = await screen.findByRole('menuitemcheckbox', {
      name: /All commits/
    })
    expect(all.getAttribute('aria-checked')).toBe('false')

    fireEvent.click(screen.getByRole('menuitem', { name: /Commits/ }))
    await waitFor(() =>
      expect(client.gitCommitsDiff).toHaveBeenCalledWith('s1', [
        'c3',
        'c2',
        'c1'
      ])
    )
    await screen.findByText('commits-c3-c2-c1.txt')
    expect(
      screen
        .getByRole('menuitemcheckbox', { name: /All commits/ })
        .getAttribute('aria-checked')
    ).toBe('true')

    // Unticking two leaves only "Fix parser".
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Add docs/ }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Start/ }))
    await waitFor(() =>
      expect(client.gitCommitsDiff).toHaveBeenLastCalledWith('s1', ['c2'])
    )
    await screen.findByText('commits-c2.txt')
    expect(
      screen.getByRole('button', { name: 'Changes scope' }).textContent
    ).toContain('1 commit')
  })

  it('opens a collapsed file, and keeps two copies of the same path separate', async () => {
    const client = makeClient()
    const twice = `${diffFor('src/app.ts')}${diffFor('src/app.ts')}`
    client.gitDiff.mockResolvedValue({ diff: twice, scope: 'uncommitted' })
    const opened: string[] = []
    render(
      <DiffPanel
        client={client}
        sessionId="s1"
        onOpenFile={path => opened.push(path)}
      />
    )

    await screen.findAllByText('app.ts')
    const rows = screen
      .getAllByRole('button')
      .filter(
        button =>
          button.hasAttribute('aria-expanded') &&
          button.textContent?.includes('app.ts')
      )
    expect(rows).toHaveLength(2)
    expect(rows[0].getAttribute('aria-expanded')).toBe('false')
    expect(rows[0].querySelector('svg')).toBeTruthy()

    fireEvent.click(rows[0])
    expect(rows[0].getAttribute('aria-expanded')).toBe('true')
    expect(rows[1].getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByText('two')).toBeTruthy()

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Open src/app.ts' })[0]
    )
    expect(opened).toEqual(['src/app.ts'])
  })

  it('adds a line reference from the diff', async () => {
    const client = makeClient()
    const refs: Array<[string, number]> = []
    render(
      <DiffPanel
        client={client}
        sessionId="s1"
        onAddLineRef={(path, line) => refs.push([path, line])}
      />
    )
    const row = await screen.findByRole('button', { name: /uncommitted\.txt/ })
    fireEvent.click(row)
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Add uncommitted.txt line 2 to the message'
      })
    )
    expect(refs).toEqual([['uncommitted.txt', 2]])
  })
})
