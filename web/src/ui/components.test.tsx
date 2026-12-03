/** Shared pieces: a Sheet that keeps focus where the person types, a TopBar that takes it on navigation. */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/i18n'
import { ListRow, ListSection, Sheet, TopBar } from './components'

/** A caller as the screens write one: an inline onClose, a field in parent state. */
function MoveClass({ onClose }: { onClose: () => void }) {
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  return (
    <>
      <button type="button">behind</button>
      <Sheet title="Move class" onClose={() => onClose()}>
        <label htmlFor="d">Date</label>
        <input id="d" value={date} onChange={(e) => setDate(e.target.value)} />
        <label htmlFor="t">Time</label>
        <input id="t" value={time} onChange={(e) => setTime(e.target.value)} />
        <button type="button">Save</button>
      </Sheet>
    </>
  )
}

function mount(onClose = vi.fn()) {
  render(
    <I18nProvider lang="en">
      <MoveClass onClose={onClose} />
    </I18nProvider>,
  )
  return onClose
}

describe('Sheet', () => {
  it('focuses the first field once, then leaves the cursor where the person types', async () => {
    mount()
    expect(screen.getByLabelText('Date')).toHaveFocus()
    await userEvent.click(screen.getByLabelText('Time'))
    // Every keystroke re-renders the parent with a new onClose.
    await userEvent.keyboard('1730')
    expect(screen.getByLabelText('Time')).toHaveValue('1730')
    expect(screen.getByLabelText('Date')).toHaveValue('')
    expect(screen.getByLabelText('Time')).toHaveFocus()
  })

  it('makes the page behind it inert while open, and keeps Tab inside', async () => {
    mount()
    const behind = screen.getByRole('button', { name: 'behind', hidden: true })
    expect(behind).toHaveAttribute('inert')
    screen.getByRole('button', { name: 'Save' }).focus()
    await userEvent.tab()
    expect(screen.getByLabelText('Date')).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
  })

  it('closes on Escape, restores the background and returns focus on unmount', async () => {
    function Host() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            open
          </button>
          {open ? (
            <Sheet title="Sheet" onClose={() => setOpen(false)}>
              <input aria-label="field" />
            </Sheet>
          ) : null}
        </>
      )
    }
    render(
      <I18nProvider lang="en">
        <Host />
      </I18nProvider>,
    )
    const opener = screen.getByRole('button', { name: 'open' })
    await userEvent.click(opener)
    expect(screen.getByLabelText('field')).toHaveFocus()
    expect(opener).toHaveAttribute('inert')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByLabelText('field')).toBeNull()
    expect(opener).not.toHaveAttribute('inert')
    expect(opener).toHaveFocus()
  })
})

describe('TopBar', () => {
  function app() {
    render(
      <I18nProvider lang="en">
        <MemoryRouter initialEntries={['/a']}>
          <nav>
            <Link to="/b">to b</Link>
          </nav>
          <main>
            <Routes>
              <Route path="/a" element={<TopBar title="Screen A" />} />
              <Route path="/b" element={<TopBar title="Screen B" />} />
            </Routes>
          </main>
        </MemoryRouter>
      </I18nProvider>,
    )
  }

  it('leaves focus alone on the first load, and moves it to the new heading on navigation', async () => {
    app()
    expect(screen.getByRole('heading', { name: 'Screen A' })).not.toHaveFocus()
    await userEvent.click(screen.getByRole('link', { name: 'to b' }))
    expect(screen.getByRole('heading', { name: 'Screen B' })).toHaveFocus()
  })
})

describe('ListRow and ListSection', () => {
  it('a section counts its rows beside its title, inside the heading', () => {
    render(
      <MemoryRouter>
        <ListSection title="To verify" count={8} action={<a href="/verify">Review all</a>}>
          <ListRow primary="Rifat Saha" meta="bKash · 16 h ago" to="/verify/p1" />
        </ListSection>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'To verify 8' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Rifat Saha/ })).toHaveAttribute('href', '/verify/p1')
    expect(screen.getByRole('link', { name: 'Review all' })).toBeInTheDocument()
  })

  it('a section with no rows says its empty line and draws no list', () => {
    render(
      <MemoryRouter>
        <ListSection title="To verify" count={0} empty="Nothing waiting" />
      </MemoryRouter>,
    )
    expect(screen.getByText('Nothing waiting')).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('a row shows one meta line, an exception only when given, and is a link only with somewhere to go', () => {
    render(
      <MemoryRouter>
        <ListSection title="Late">
          <ListRow primary="Prova Saha" meta="Morning batch" flag="Never reminded" />
          <ListRow primary="Nafis Alam" meta="Morning batch" />
        </ListSection>
      </MemoryRouter>,
    )
    expect(screen.getAllByText('Morning batch')).toHaveLength(2)
    expect(screen.getAllByText('Never reminded')).toHaveLength(1)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })
})
