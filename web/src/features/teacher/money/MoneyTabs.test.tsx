import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderScreen } from '../../../test/render'
import { VerifyCountContext } from '../../../shell/verifyCount'
import { MoneyTabs } from './MoneyTabs'

function renderTabs(path: string, count: number | null = null) {
  return renderScreen(
    <VerifyCountContext.Provider value={count}>
      <MoneyTabs />
    </VerifyCountContext.Provider>,
    path,
  )
}

describe('MoneyTabs', () => {
  it('shows the three daily segments on a phone', () => {
    renderTabs('/verify')
    const nav = screen.getByRole('navigation', { name: 'Money' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['To verify', 'Dues', 'This month'])
  })

  it('marks the segment for the current screen', () => {
    renderTabs('/dues')
    expect(screen.getByRole('link', { name: 'Dues' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'To verify' })).not.toHaveAttribute('aria-current')
  })

  it('keeps Dues current on a seat, which Dues opens', () => {
    renderTabs('/seats/e1/fees')
    expect(screen.getByRole('link', { name: 'Dues' })).toHaveAttribute('aria-current', 'page')
  })

  it('carries the waiting count on To verify, with words for a screen reader', () => {
    renderTabs('/verify', 4)
    expect(screen.getByLabelText('4 payments to verify')).toHaveTextContent('4')
  })

  it('shows no count when nothing waits or the count is unknown', () => {
    renderTabs('/verify', 0)
    expect(screen.queryByLabelText(/payments to verify/)).toBeNull()
  })

  it('links each segment to its own address', () => {
    renderTabs('/verify')
    expect(screen.getByRole('link', { name: 'This month' })).toHaveAttribute('href', '/collections')
  })
})
