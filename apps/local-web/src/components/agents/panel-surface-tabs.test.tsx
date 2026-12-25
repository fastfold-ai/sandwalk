import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  PanelAddMenu,
  PanelAppRail,
  PanelLauncher,
  PanelSurfaceTabs
} from '@/components/agents/panel-surface-tabs'

afterEach(() => {
  cleanup()
})

describe('PanelSurfaceTabs', () => {
  it('keeps open surfaces as tabs and opens another from the plus menu', async () => {
    const onOpen = vi.fn()
    const onSelect = vi.fn()
    render(
      <PanelSurfaceTabs
        tabs={['files', 'changes']}
        active="files"
        codingEnabled
        onSelect={onSelect}
        onCloseTab={vi.fn()}
        onOpen={onOpen}
        onClosePanel={vi.fn()}
      />
    )

    expect(screen.getByRole('tab', { name: 'Files' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Changes' })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Changes' }))
    expect(onSelect).toHaveBeenCalledWith('changes')

    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Open a panel tab' })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: /Browser/ }))
    expect(onOpen).toHaveBeenCalledWith('browser')
  })

  it('names the repository in the add menu and opens a surface from the launcher', async () => {
    const onOpen = vi.fn()
    render(
      <>
        <PanelAddMenu
          codingEnabled
          repositoryName="sandwalk-landing"
          onOpen={onOpen}
        />
        <PanelLauncher codingEnabled onOpen={onOpen} />
      </>
    )

    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Open a panel tab' })
    )
    expect(await screen.findByText('On sandwalk-landing')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Changes' }))
    expect(onOpen).toHaveBeenCalledWith('changes')
  })

  it('opens the apps launcher from the right rail', () => {
    const onShowApps = vi.fn()
    const onOpen = vi.fn()
    render(
      <PanelAppRail
        codingEnabled
        repositoryName="sandwalk-landing"
        onOpen={onOpen}
        onShowApps={onShowApps}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show Apps' }))
    expect(onShowApps).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Files' }))
    expect(onOpen).toHaveBeenCalledWith('files')
    fireEvent.click(screen.getByRole('button', { name: 'Expand apps' }))
    expect(screen.getByText('On sandwalk-landing')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Files' }).textContent).toContain(
      'Files'
    )
  })
})
