import { describe, expect, it } from 'vitest'
import { BUNDLES } from './i18n'

/**
 * Where each template puts the teacher's name, so the right fallback
 * fills it when the teacher has no name.
 *
 * `pay_teacher_fallback` ("Your teacher") opens a sentence and
 * `pay_teacher_fallback_in_sentence` ("your teacher") sits inside one.
 * "Waiting for Your teacher to check it" was the bug. Each call site picks
 * one by where its template puts the name, so a reworded template that
 * moves the name would bring the bug back silently; this pins the
 * positions instead. Android fills the same keys the same way.
 */
const TEMPLATES: [key: string, arg: number, where: 'opens' | 'inside'][] = [
  ['web_pay_no_methods_body', 1, 'inside'],
  ['web_pay_cash_1', 2, 'inside'],
  ['web_pay_cash_1_any', 1, 'inside'],
  ['web_pay_tell_mobile', 2, 'opens'],
  ['web_pay_tell_bank', 1, 'opens'],
  ['web_pay_next_2', 1, 'opens'],
  ['web_fees_waiting_body', 1, 'inside'],
  ['web_fees_rejected_body', 1, 'opens'],
  ['pay_recorded_body_approved', 2, 'inside'],
  ['pay_recorded_body_rejected', 2, 'inside'],
  ['pay_sent_body_cash', 1, 'opens'],
  ['pay_sent_body_bank', 1, 'opens'],
  ['pay_sent_body_mobile', 1, 'opens'],
  ['fam_pay_no_methods_body', 1, 'inside'],
  ['fam_pay_cash_1', 2, 'inside'],
  ['fam_pay_cash_1_any', 1, 'inside'],
  ['fam_pay_tell_mobile', 2, 'opens'],
  ['fam_pay_tell_bank', 1, 'opens'],
  ['fam_pay_next_2', 1, 'opens'],
  ['fam_fees_waiting_body', 1, 'inside'],
  ['fam_fees_rejected_body', 1, 'opens'],
]

describe('the teacher fallback', () => {
  it.each(TEMPLATES)('%s puts the name where its call site assumes', (key, arg, where) => {
    const template = BUNDLES.en[key]
    if (typeof template !== 'string') throw new Error(`${key} is not a plain string`)
    const before = template.slice(0, template.indexOf(`{${arg}}`))
    expect(template).toContain(`{${arg}}`)
    const opens = before.trim() === '' || /[.!?]\s*$/.test(before)
    expect(opens ? 'opens' : 'inside').toBe(where)
  })

  it('has a lower-case form for inside a sentence, and one form in Bangla', () => {
    expect(BUNDLES.en.pay_teacher_fallback).toBe('Your teacher')
    expect(BUNDLES.en.pay_teacher_fallback_in_sentence).toBe('your teacher')
    expect(BUNDLES.bn.pay_teacher_fallback_in_sentence).toBe(BUNDLES.bn.pay_teacher_fallback)
  })
})
