/**
 * The attendance list both lenses record a class with: the batch owner's
 * Record class (`SessionScreen`) and a centre teacher's class
 * (`classTeacher/ClassScreen`). One component, so one interaction: every
 * seat starts Present, P and A per row with the student's name in each
 * label, "All present", and P/A keys only while focus is in the list.
 *
 * It holds no state of its own and sends nothing: the screen owns the
 * marks and decides when to save. Whether the class takes attendance at
 * all is the server's `writable`.
 */
import type { KeyboardEvent } from 'react'
import { initial } from '../../../core/format'
import { useT } from '../../../i18n/i18n'
import { Section } from '../../../ui/components'
import { tally, type Seat } from './mappers'
// Its own styles, for the lens whose screens load without the classes area.
import './classes.css'

/** "16 present · 2 absent": counted from the marks on screen, nothing else. */
export function TallyText({ seats }: { seats: Seat[] }) {
  const { t } = useT()
  const { present, absent } = tally(seats)
  return (
    <>
      <span className="tally-item present">
        <span className="dot" aria-hidden="true" />
        {t('web_class_tally_present', present)}
      </span>
      <span className="tally-item absent">
        <span className="dot" aria-hidden="true" />
        {t('web_class_tally_absent', absent)}
      </span>
    </>
  )
}

export function AttendanceRoster({
  seats,
  writable,
  disabled,
  onChange,
}: {
  seats: Seat[]
  /** The server's answer: does this class take attendance here? */
  writable: boolean
  /** Shown but not changeable, such as while the record is stale. */
  disabled: boolean
  onChange: (next: Seat[]) => void
}) {
  const { t, plural } = useT()
  const mark = (enrollmentId: string, present: boolean) =>
    onChange(seats.map((x) => (x.enrollmentId === enrollmentId ? { ...x, present } : x)))

  /** P or A marks the focused student, only while focus is inside the roster. */
  function onRosterKey(e: KeyboardEvent<HTMLUListElement>) {
    if (disabled || e.altKey || e.ctrlKey || e.metaKey) return
    const key = e.key.toLowerCase()
    if (key !== 'p' && key !== 'a') return
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-seat]')
    const id = row?.dataset.seat
    if (!id) return
    e.preventDefault()
    mark(id, key === 'p')
  }

  return (
    <Section
      title={plural('classday_attendance', seats.length)}
      aside={
        writable && seats.length > 0 ? (
          <button
            type="button"
            className="btn btn-tonal btn-small"
            disabled={disabled}
            onClick={() => onChange(seats.map((s) => ({ ...s, present: true })))}
          >
            {t('web_class_all_present')}
          </button>
        ) : null
      }
    >
      {!writable ? (
        <div className="card meta">{t('attendance_read_only')}</div>
      ) : seats.length === 0 ? (
        <div className="card meta">{t('roster_empty')}</div>
      ) : (
        <>
          <p className="meta" style={{ marginTop: 0 }}>
            {t('web_class_starts_present')}
          </p>
          <ul className="card flush list attendance-list" onKeyDown={onRosterKey}>
            {seats.map((s, i) => (
              <li key={s.enrollmentId} className="att-row" data-seat={s.enrollmentId}>
                <span className="seat-no meta" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="avatar att-avatar" aria-hidden="true">
                  {initial(s.displayName)}
                </span>
                <span className="grow">
                  <span className="title seat-name">{s.displayName}</span>
                  {s.present ? null : (
                    <span className="meta att-word absent">{t('attendance_absent')}</span>
                  )}
                </span>
                <span
                  className="att"
                  role="group"
                  aria-label={t('web_class_attendance_for', s.displayName)}
                >
                  <button
                    type="button"
                    className="att-p"
                    aria-pressed={s.present}
                    aria-label={t('web_class_mark_present', s.displayName)}
                    disabled={disabled}
                    onClick={() => mark(s.enrollmentId, true)}
                  >
                    P
                  </button>
                  <button
                    type="button"
                    className="att-a"
                    aria-pressed={!s.present}
                    aria-label={t('web_class_mark_absent', s.displayName)}
                    disabled={disabled}
                    onClick={() => mark(s.enrollmentId, false)}
                  >
                    A
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <p className="meta keys-hint">{t('web_class_keys_hint')}</p>
        </>
      )}
    </Section>
  )
}
