/**
 * The class days and times of a batch, as Create batch and Schedule edit
 * them: day chips, then either one time range for every day ("Same time
 * every day", how most batches run) or a time per day. The server stores a
 * time per slot, so both shapes are the same write.
 *
 * Labels name the field and never embed its value, so a screen reader
 * reads the time once, from the input. A time that ends before it starts
 * is flagged on the field it belongs to.
 */
import { useId } from 'react'
import { useT } from '../../../i18n/i18n'
import { WEEK_ORDER } from '../mappers'
import { toggleDay, weekDays, type WeekDraft } from './mappers'
import './fields.css'

/** Server weekday (0 = Monday) → string key. Kept here too so this file needs nothing from Batches. */
const DAY_KEYS = [
  'weekday_mon',
  'weekday_tue',
  'weekday_wed',
  'weekday_thu',
  'weekday_fri',
  'weekday_sat',
  'weekday_sun',
] as const

export function WeekEditor({
  draft,
  onChange,
  bad,
  error,
  idPrefix = 'wk',
}: {
  draft: WeekDraft
  onChange: (next: WeekDraft) => void
  /** Which range is wrong, from `badSlot`, once the person tried to save. */
  bad: number | 'same' | null
  error: string | null
  idPrefix?: string
}) {
  const { t } = useT()
  const sameId = useId()
  const errorId = `${idPrefix}-time-error`
  const days = weekDays(draft, WEEK_ORDER)
  const dayName = (d: number) => t(DAY_KEYS[d] ?? 'weekday_mon')
  const invalid = (which: 'same' | number) =>
    bad === which ? { 'aria-invalid': true as const, 'aria-describedby': errorId } : {}

  return (
    <>
      <fieldset className="field" style={{ marginTop: 0 }}>
        <legend>{t('schedule_days')}</legend>
        <div className="chips">
          {WEEK_ORDER.map((d) => (
            <button
              key={d}
              type="button"
              className="chip chip-filter"
              aria-pressed={days.includes(d)}
              onClick={() => onChange(toggleDay(draft, d))}
            >
              {dayName(d)}
            </button>
          ))}
        </div>
      </fieldset>
      {days.length === 0 ? (
        <p className="meta">{t('schedule_none')}</p>
      ) : (
        <div className="week-times">
          <label className="choice week-same" htmlFor={sameId}>
            <input
              id={sameId}
              type="checkbox"
              role="switch"
              checked={draft.same}
              onChange={(e) => {
                const same = e.target.checked
                // Turning per-day on starts every day from the shared time.
                onChange(
                  same
                    ? { ...draft, same }
                    : {
                        ...draft,
                        same,
                        slots: draft.slots.map((s) => ({
                          ...s,
                          start: draft.start,
                          end: draft.end,
                        })),
                      },
                )
              }}
            />
            <span>{t('web_week_same_time')}</span>
          </label>
          {draft.same ? (
            <div className="grid-2-fields">
              <div className="field">
                <label htmlFor={`${idPrefix}-start`}>{t('web_classes_starts')}</label>
                <input
                  id={`${idPrefix}-start`}
                  type="time"
                  value={draft.start}
                  onChange={(e) => onChange({ ...draft, start: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor={`${idPrefix}-end`}>{t('web_week_ends')}</label>
                <input
                  id={`${idPrefix}-end`}
                  type="time"
                  value={draft.end}
                  onChange={(e) => onChange({ ...draft, end: e.target.value })}
                  {...invalid('same')}
                />
              </div>
            </div>
          ) : (
            <ul className="card flush list week-days">
              {draft.slots
                .map((s, i) => ({ s, i }))
                .sort((a, b) => WEEK_ORDER.indexOf(a.s.weekday) - WEEK_ORDER.indexOf(b.s.weekday))
                .map(({ s, i }) => (
                  <li key={`${s.weekday}-${i}`} className="row week-day">
                    <span className="week-day-name">{dayName(s.weekday)}</span>
                    <input
                      type="time"
                      aria-label={t('web_week_day_starts', dayName(s.weekday))}
                      value={s.start}
                      onChange={(e) =>
                        onChange({
                          ...draft,
                          slots: draft.slots.map((x, j) =>
                            j === i ? { ...x, start: e.target.value } : x,
                          ),
                        })
                      }
                    />
                    <span aria-hidden="true">–</span>
                    <input
                      type="time"
                      aria-label={t('web_week_day_ends', dayName(s.weekday))}
                      value={s.end}
                      onChange={(e) =>
                        onChange({
                          ...draft,
                          slots: draft.slots.map((x, j) =>
                            j === i ? { ...x, end: e.target.value } : x,
                          ),
                        })
                      }
                      {...invalid(i)}
                    />
                  </li>
                ))}
            </ul>
          )}
          {error ? (
            <span className="field-error" id={errorId} role="alert">
              {error}
            </span>
          ) : null}
        </div>
      )}
    </>
  )
}
