/**
 * A centre teacher's classes (CT-Classes-M): seven days at a time from
 * today, across every centre they teach at, each opening to its roster
 * and topic. The list is the server's: only classes assigned to this
 * account appear. The week navigator says which dates it shows and offers
 * a way back to this week; a class opens with its name, date and time
 * passed along, so its screen can say which class it is.
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { listMyClasses } from '../../api/endpoints'
import { formatClock, formatLongDay, formatShortDate } from '../../core/format'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import {
  EmptyState,
  ErrorCard,
  Loading,
  Section,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../ui/components'
import { ChevronIcon } from '../../ui/icons'
import { useFlash } from '../teacher/classes/flash'
import { byDay, isoDay, shiftWeek, weekFrom } from '../teacher/centre/timetable'
import { classState } from './model'
import './classTeacher.css'

export function MyClasses() {
  const { t, lang } = useT()
  const [today] = useState(() => isoDay(new Date()))
  const [start, setStart] = useState(today)
  const [flash, dismissFlash] = useFlash()
  const days = weekFrom(start)
  const last = days[6] ?? start
  const { resource, reload } = useResource((signal) => listMyClasses(start, last, signal), [start])
  const thisWeek = start === today
  const backToThisWeek = (
    <button type="button" className="btn btn-outline" onClick={() => setStart(today)}>
      {t('web_ct_this_week')}
    </button>
  )

  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={3} />
  else if (resource.state === 'failed')
    body = <ErrorCard title={t('my_classes_title')} error={resource.error} onRetry={reload} />
  else if (resource.data.length === 0)
    body = (
      <EmptyState
        title={t('my_classes_title')}
        body={t('my_classes_empty')}
        action={thisWeek ? null : backToThisWeek}
      />
    )
  else
    body = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        {byDay(
          days,
          resource.data.map((c) => ({ ...c, batch_id: '', overridden: false })),
        )
          .filter(([, list]) => list.length > 0)
          .map(([day, list]) => (
            <Section
              key={day}
              title={
                day === today
                  ? t('web_ct_today_heading', formatLongDay(day, lang))
                  : formatLongDay(day, lang)
              }
            >
              <ul className="card flush list">
                {list.map((c) => {
                  const mine = resource.data.find((m) => m.session_id === c.session_id)
                  const cancelled = c.status === 'cancelled'
                  return (
                    <li key={c.session_id}>
                      <Link
                        className="row"
                        to={`/my-classes/${c.session_id}`}
                        state={mine ? classState(mine) : undefined}
                      >
                        <span className="meta ct-time">{formatClock(c.start_time, lang)}</span>
                        <span className="grow">
                          <span className="title" style={{ display: 'block' }}>
                            {c.batch_name}
                            {c.subject ? ` · ${c.subject}` : ''}
                          </span>
                          <span className="meta">
                            {[mine?.centre_name, c.room_name].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <span className="end">
                          {cancelled ? (
                            <span className="chip chip-neutral">{t('timetable_cancelled')}</span>
                          ) : mine?.topic_logged ? (
                            <span className="chip chip-paid">{t('my_class_topic_logged')}</span>
                          ) : null}
                        </span>
                        <ChevronIcon />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </Section>
          ))}
      </>
    )

  return (
    <>
      <TopBar title={t('my_classes_title')} subtitle={t('my_classes_sub')} />
      <div className="ct-week" role="group" aria-label={t('web_ct_week_nav')}>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('timetable_prev_week')}
          onClick={() => setStart(shiftWeek(start, -1))}
        >
          <span aria-hidden="true">‹</span>
        </button>
        <div className="ct-week-label">
          <span className="title">{thisWeek ? t('web_ct_this_week') : t('web_ct_week_of')}</span>
          <span className="meta" aria-live="polite">
            {t('web_ct_week_range', formatShortDate(start, lang), formatShortDate(last, lang))}
          </span>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('timetable_next_week')}
          onClick={() => setStart(shiftWeek(start, 1))}
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
      {thisWeek || resource.state !== 'loaded' || resource.data.length === 0 ? null : (
        <div className="button-row" style={{ marginTop: 0 }}>
          {backToThisWeek}
        </div>
      )}
      {body}
      {flash ? <Snackbar text={flash.text} onDismiss={dismissFlash} /> : null}
    </>
  )
}
