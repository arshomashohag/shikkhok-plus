import { describe, expect, it } from 'vitest'
import { homeFor, isTabActive, MONEY_PATHS, tabsFor } from './nav'

const labels = (tabs: ReturnType<typeof tabsFor>) => tabs.map((t) => t.label)

describe('tabsFor', () => {
  it('gives a teacher five phone tabs, with Money in place of Dues', () => {
    const phone = tabsFor('teacher').filter((t) => !t.section)
    expect(labels(phone)).toEqual([
      'nav_today',
      'nav_batches',
      'nav_students',
      'web_nav_money',
      'nav_more',
    ])
  })

  it('opens Money on the payments to verify and puts their count on it', () => {
    const money = tabsFor('teacher').find((t) => t.label === 'web_nav_money')
    expect(money?.to).toBe('/verify')
    expect(money?.badge).toBe('verify')
  })

  it('lists the hub tools in a rail section for every teacher', () => {
    const hub = tabsFor('teacher').filter((t) => t.section === 'hub')
    expect(hub.map((t) => t.to)).toEqual(['/more/hub', '/more/hub/enquiries', '/more/hub/reviews'])
  })

  it('adds the centre tools only inside a centre workspace', () => {
    expect(tabsFor('teacher', false).some((t) => t.section === 'centre')).toBe(false)
    const centre = tabsFor('teacher', true).filter((t) => t.section === 'centre')
    expect(centre.map((t) => t.to)).toEqual([
      '/centre-timetable',
      '/centre-staff',
      '/centre-members',
    ])
  })

  it('never puts a rail section item on a family, class-teacher or role-less bar', () => {
    for (const lens of ['student', 'guardian', 'class_teacher', null] as const) {
      expect(tabsFor(lens).some((t) => t.section)).toBe(false)
    }
  })

  it('gives a student My batches · Fees · More, and a guardian Children · Fees · More', () => {
    expect(labels(tabsFor('student'))).toEqual(['nav_my_batches', 'nav_fees', 'nav_more'])
    expect(labels(tabsFor('guardian'))).toEqual(['nav_children', 'nav_fees', 'nav_more'])
    for (const lens of ['student', 'guardian'] as const) {
      expect(tabsFor(lens).find((t) => t.label === 'nav_fees')?.to).toBe('/fees')
    }
  })

  it('moves a family account’s unread count from More to the app bar bell', () => {
    for (const lens of ['student', 'guardian'] as const) {
      expect(tabsFor(lens).some((t) => t.badge)).toBe(false)
    }
    expect(tabsFor('teacher').find((t) => t.to === '/more')?.badge).toBe('unread')
  })

  it('keeps the family home tab current inside a seat', () => {
    const mine = tabsFor('student')[0]!
    const child = tabsFor('guardian')[0]!
    expect(isTabActive(mine, '/my/e1/progress')).toBe(true)
    expect(isTabActive(mine, '/fees')).toBe(false)
    expect(isTabActive(child, '/child/e1')).toBe(true)
    expect(isTabActive(child, '/reviews/b1')).toBe(true)
  })

  it('always leaves an account with no role a way to More', () => {
    expect(labels(tabsFor(null))).toEqual(['nav_invitations', 'nav_more'])
  })
})

describe('isTabActive', () => {
  const money = tabsFor('teacher').find((t) => t.label === 'web_nav_money')!
  const batches = tabsFor('teacher').find((t) => t.to === '/batches')!

  it.each(MONEY_PATHS.map((p) => [p]))('keeps Money current on %s', (path) => {
    expect(isTabActive(money, path)).toBe(true)
  })

  it('keeps Money current on a seat fee history', () => {
    expect(isTabActive(money, '/seats/e1/fees')).toBe(true)
  })

  it('does not light Money on a lookalike path', () => {
    expect(isTabActive(money, '/verifying')).toBe(false)
    expect(isTabActive(money, '/today')).toBe(false)
  })

  it('keeps Batches current inside a batch', () => {
    expect(isTabActive(batches, '/batches/b1/fees')).toBe(true)
  })
})

describe('homeFor', () => {
  it('lands a teacher on Today', () => {
    expect(homeFor('teacher')).toBe('/today')
  })

  it('keeps every other lens on its first tab', () => {
    for (const lens of ['class_teacher', 'student', 'guardian', null] as const) {
      expect(homeFor(lens)).toBe(tabsFor(lens)[0]?.to)
    }
  })
})
