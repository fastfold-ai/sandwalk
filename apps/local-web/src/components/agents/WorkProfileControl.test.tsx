import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  WorkProfileControl,
  workProfileFromSettings
} from '@/components/agents/WorkProfileControl'

afterEach(() => cleanup())

describe('WorkProfileControl', () => {
  it('defaults unknown values to coding', () => {
    expect(workProfileFromSettings(undefined)).toBe('coding')
    expect(workProfileFromSettings('science')).toBe('science')
  })

  it('lets the user switch profiles', () => {
    const onChange = vi.fn()
    render(
      <WorkProfileControl value="coding" onChange={onChange} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Science' }))
    expect(onChange).toHaveBeenCalledWith('science')
  })

  it('keeps the explanation on the help icon', () => {
    render(<WorkProfileControl value="coding" onChange={() => undefined} />)
    expect(screen.getByRole('button', { name: 'About work profile' })).toBeTruthy()
    expect(screen.queryByText(/writeups/i)).toBeNull()
    expect(screen.queryByText(/whatever you ask/i)).toBeNull()
  })
})
