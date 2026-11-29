/**
 * The fields Create batch and Edit batch share: subjects as chips, the
 * monthly fee with its ৳ sign, and the due day as a choice of 1–31.
 *
 * Every label names its field and never its value. An error is linked to
 * its field with `aria-describedby`, next to the help text, and the field
 * is marked `aria-invalid`.
 */
import { useT } from '../../../i18n/i18n'
import './fields.css'

/** `aria-describedby` from whichever ids are present. */
function describedBy(...ids: (string | null | undefined | false)[]): string | undefined {
  const list = ids.filter(Boolean)
  return list.length ? list.join(' ') : undefined
}

/** Split typed text into subject names on Latin and Bangla commas. */
export function subjectParts(raw: string): string[] {
  return raw
    .split(/[,،]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** The chips plus whatever is still typed in the add field, without repeats. */
export function withPending(subjects: readonly string[], pending: string): string[] {
  const out = [...subjects]
  for (const name of subjectParts(pending)) if (!out.includes(name)) out.push(name)
  return out
}

export function SubjectChips({
  id,
  subjects,
  pending,
  onSubjects,
  onPending,
  error,
}: {
  id: string
  subjects: string[]
  pending: string
  onSubjects: (next: string[]) => void
  onPending: (next: string) => void
  error?: string
}) {
  const { t } = useT()
  const add = () => {
    if (!pending.trim()) return
    onSubjects(withPending(subjects, pending))
    onPending('')
  }
  return (
    <fieldset
      className="field"
      aria-describedby={describedBy(`${id}-help`, error && `${id}-error`)}
    >
      <legend>{t('web_batch_subjects')}</legend>
      {subjects.length > 0 ? (
        <ul className="subject-chips">
          {subjects.map((s) => (
            <li key={s} className="chip chip-neutral subject-chip">
              <span>{s}</span>
              <button
                type="button"
                className="subject-remove"
                aria-label={t('web_batch_subject_remove', s)}
                onClick={() => onSubjects(subjects.filter((x) => x !== s))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="subject-add">
        <label htmlFor={`${id}-add`} className="visually-hidden">
          {subjects.length ? t('web_batch_subject_add_another') : t('web_batch_subject_add_first')}
        </label>
        <input
          id={`${id}-add`}
          value={pending}
          maxLength={120}
          placeholder={
            subjects.length ? t('web_batch_subject_add_another') : t('web_batch_subject_add_first')
          }
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(`${id}-help`, error && `${id}-error`)}
          onChange={(e) => {
            const v = e.target.value
            // A comma finishes a subject, as on a phone keyboard.
            if (/[,،]$/.test(v)) {
              onSubjects(withPending(subjects, v))
              onPending('')
            } else onPending(v)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
        <button type="button" className="btn btn-tonal btn-small" onClick={add}>
          {t('web_batch_subject_add')}
        </button>
      </div>
      <span className="help" id={`${id}-help`}>
        {t('web_batch_subject_help')}
      </span>
      {error ? (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      ) : null}
    </fieldset>
  )
}

export function FeeInput({
  id,
  label,
  value,
  onChange,
  help,
  error,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  help?: string
  error?: string
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="money-input">
        <span className="money-affix" aria-hidden="true">
          ৳
        </span>
        <input
          id={id}
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(help && `${id}-help`, error && `${id}-error`)}
        />
      </div>
      {help ? (
        <span className="help" id={`${id}-help`}>
          {help}
        </span>
      ) : null}
      {error ? (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      ) : null}
    </div>
  )
}

/** "" for no due day, else 1–31. */
export function DueDaySelect({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (v: string) => void
}) {
  const { t } = useT()
  return (
    <div className="field">
      <label htmlFor={id}>{t('web_batch_due_day')}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={`${id}-help`}
      >
        <option value="">{t('web_batch_due_day_none')}</option>
        {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
          <option key={d} value={d}>
            {t('web_batch_due_day_option', d)}
          </option>
        ))}
      </select>
      <span className="help" id={`${id}-help`}>
        {t('web_batch_due_day_help')}
      </span>
    </div>
  )
}
