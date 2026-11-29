/**
 * T1 · Today. The teacher's day: today's classes in time order with the
 * next one highlighted and one "Take attendance", the payments waiting to
 * be checked, and what is owed.
 *
 * **Every figure and every status is the server's.** The outstanding total,
 * its overdue part and the "not late yet" composition come from the
 * server (`/v1/me/today`, and the dues summary's server-computed groups
 * and shares); a class is next, recorded or cancelled because the server
 * said so. Nothing here adds or compares an amount [TC-9] [D-31].
 *
 * The dues summary is read beside Today and is optional: when it cannot
 * be read, the card shows the total without the bar rather than failing.
 */
import { Link, useNavigate } from 'react-router'
import { readDues, readToday } from '../../api/endpoints'
import type { ApiError } from '../../api/errors'
import { ago, formatClock, formatLongDay, formatShortMonth, initial } from '../../core/format'
import { useResource } from '../../core/useResource'
import { useWide } from '../../core/useWide'
import { useT } from '../../i18n/i18n'
import {
  Avatar,
  ErrorCard,
  Loading,
  Section,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../ui/components'
import { CheckIcon, PlusIcon, WarningIcon } from '../../ui/icons'
import { useFlash } from './classes/flash'
import { classLinkState } from './classes/link'
import { paths } from './paths'
import {
  BUCKET_ORDER,
  mapDues,
  mapToday,
  reviewName,
  type DuesBucket,
  type DuesModel,
  type TodayClass,
  type TodayModel,
} from './mappers'
import './teacher.css'

/** The legend's swatches: each at least 3:1 against the card (tokens.css). */
export const DUES_SWATCH: Record<DuesBucket, string> = {
  over_30: 'var(--overdue-fill)',
  late: 'var(--late-swatch)',
  not_late: 'var(--due-swatch)',
}

const BUCKET_LABEL: Record<DuesBucket, string> = {
  over_30: 'dues_group_over_30',
  late: 'dues_group_late',
  not_late: 'web_today_not_late',
}

interface TodayData {
  model: TodayModel
  dues: DuesModel | null
}

async function load(signal?: AbortSignal): Promise<TodayData> {
  const [model, dues] = await Promise.all([
    readToday(signal).then(mapToday),
    // Optional: the card falls back to the total alone.
    readDues(signal)
      .then(mapDues)
      .catch(() => null),
  ])
  return { model, dues }
}

export function Today() {
  const { t } = useT()
  const { resource, reload } = useResource((signal) => load(signal), [])

  if (resource.state === 'loading') {
    return (
      <>
        <TopBar title={t('today_title')} />
        <div aria-busy="true">
          <Loading rows={2} />
          <Section title={t('today_classes')}>
            <Loading rows={2} />
          </Section>
        </div>
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        <TopBar title={t('today_title')} />
        <ErrorCard title={t('today_load_failed')} error={resource.error} onRetry={reload} />
      </>
    )
  }
  return (
    <TodayLoaded
      model={resource.data.model}
      dues={resource.data.dues}
      stale={resource.error ? { error: resource.error, at: resource.loadedAt } : null}
    />
  )
}

function TodayLoaded({
  model,
  dues,
  stale,
}: {
  model: TodayModel
  dues: DuesModel | null
  stale: { error: ApiError; at: Date } | null
}) {
  const { t, lang } = useT()
  const wide = useWide()
  const navigate = useNavigate()
  const [flash, dismissFlash] = useFlash()
  const day = formatLongDay(model.date, lang)
  const toast = flash ? (
    <Snackbar
      text={flash.text}
      action={flash.to ? t('web_today_flash_edit') : undefined}
      onAction={
        flash.to
          ? () => {
              const to = flash.to as string
              dismissFlash()
              navigate(to)
            }
          : undefined
      }
      onDismiss={dismissFlash}
    />
  ) : null

  if (!model.hasBatches) {
    return (
      <>
        <TopBar title={t('today_title')} subtitle={day} />
        <FirstRun />
        <Section title={t('today_classes')}>
          <div className="card meta">{t('web_today_classes_empty')}</div>
        </Section>
        <Section title={t('today_to_verify')}>
          <div className="card meta">{t('today_to_verify_empty')}</div>
        </Section>
        {toast}
      </>
    )
  }

  const next = model.classes.find((c) => c.isNext && c.status !== 'cancelled') ?? null
  const nextTitle = next ? [next.subjectName, next.batchName].filter(Boolean).join(' · ') : ''
  const cancelled = model.classes.filter((c) => c.status === 'cancelled')

  return (
    <>
      <TopBar
        title={t('today_title')}
        subtitle={day}
        actions={
          wide ? (
            <>
              <Link to={paths.studentNew()} className="btn btn-outline">
                {t('students_add')}
              </Link>
              <Link to="/batches/new" className="btn btn-outline">
                <PlusIcon size={18} />
                {t('batch_create_title')}
              </Link>
            </>
          ) : null
        }
      />
      <div className="today-banners">
        {stale ? <StaleBanner error={stale.error} loadedAt={stale.at} /> : null}
        {cancelled.map((c) => (
          <div key={c.sessionId} className="banner info" role="status">
            <span>
              {t(
                'web_today_cancelled_banner',
                [c.subjectName, c.batchName].filter(Boolean).join(' · '),
                formatClock(c.startTime, lang),
              )}
            </span>
          </div>
        ))}
      </div>

      {wide ? (
        <div className="dash dash-2 dash-3">
          <Link to={paths.verify()} className="card kpi">
            <div className="label">{t('verify_title')}</div>
            <div className="figure">{model.toVerifyCount}</div>
            <div className="meta">
              {model.toVerifyCount > 0 ? t('web_today_waiting') : t('web_today_nothing_waiting')}
            </div>
          </Link>
          <div className="card kpi">
            <div className="label">{t('today_classes')}</div>
            <div className="figure">{model.classes.length}</div>
            <div className="meta">
              {next
                ? next.startsInMinutes !== null
                  ? t('web_today_next_in', nextTitle, next.startsInMinutes)
                  : t('web_today_next_class', nextTitle, formatClock(next.startTime, lang))
                : t('web_today_no_next')}
            </div>
          </div>
        </div>
      ) : null}

      <div className="dash dash-3-2 today-grid">
        <section className="card flush" aria-labelledby="today-classes">
          <div className="panel-head">
            <h2 id="today-classes">{t('today_classes_count', model.classes.length)}</h2>
          </div>
          {model.classes.length === 0 ? (
            <div className="meta" style={{ padding: '16px 20px' }}>
              {t('today_no_classes')}
            </div>
          ) : (
            <ol className="list agenda">
              {model.classes.map((c) => (
                <AgendaRow key={c.sessionId} item={c} date={model.date} />
              ))}
            </ol>
          )}
        </section>

        <div className="today-side">
          <ToVerifyCard model={model} />
          <OutstandingCard model={model} dues={dues} />
        </div>
      </div>
      {toast}
    </>
  )
}

/** The first-run checklist, before there is any batch. */
function FirstRun() {
  const { t } = useT()
  return (
    <section className="card setup" aria-labelledby="today-setup">
      <h2 id="today-setup">{t('web_today_setup_title')}</h2>
      <p className="meta">{t('web_today_setup_body')}</p>
      <ol className="setup-steps">
        <li className="setup-step current">
          <span className="setup-num" aria-hidden="true">
            1
          </span>
          <div className="grow">
            <div className="title">{t('web_today_step_batch')}</div>
            <p className="meta">{t('today_step_one')}</p>
            <Link className="btn btn-primary" to="/batches/new">
              {t('today_create_batch')}
            </Link>
          </div>
        </li>
        <li className="setup-step">
          <span className="setup-num" aria-hidden="true">
            2
          </span>
          <div className="grow">
            <div className="title">{t('web_today_step_students')}</div>
            <p className="meta">{t('today_step_two')}</p>
            <p className="meta">{t('web_today_step_students_after')}</p>
          </div>
        </li>
        <li className="setup-step">
          <span className="setup-num" aria-hidden="true">
            3
          </span>
          <div className="grow">
            <div className="title">{t('web_today_step_paid')}</div>
            <p className="meta">{t('web_today_step_paid_body')}</p>
            <Link className="btn btn-outline" to={paths.paymentMethods()}>
              {t('web_today_step_paid_action')}
            </Link>
          </div>
        </li>
        <li className="setup-step">
          <span className="setup-num" aria-hidden="true">
            4
          </span>
          <div className="grow">
            <div className="title">
              {t('web_today_step_hub')}{' '}
              <span className="chip chip-neutral">{t('web_today_optional')}</span>
            </div>
            <p className="meta">{t('web_today_step_hub_body')}</p>
            <Link className="btn btn-text" to="/more/hub">
              {t('web_today_step_hub_action')}
            </Link>
          </div>
        </li>
      </ol>
    </section>
  )
}

/**
 * One class in the agenda. The next class carries the one action, "Take
 * attendance"; every other class is itself the link to its screen, so no
 * row has two controls going to the same place. A cancelled class is not
 * a link: there is nothing left to do with it today.
 */
function AgendaRow({ item, date }: { item: TodayClass; date: string }) {
  const { t, lang } = useT()
  const start = formatClock(item.startTime, lang)
  const range = item.endTime ? `${start}–${formatClock(item.endTime, lang)}` : start
  const title = [item.subjectName, item.batchName].filter(Boolean).join(' · ')
  const to = paths.session(item.batchId, item.sessionId)
  const state = classLinkState('today', date)
  const time = (
    <span className="agenda-time" aria-hidden="true">
      {start}
    </span>
  )

  if (item.status === 'cancelled') {
    return (
      <li className="agenda-row cancelled">
        {time}
        <div className="grow">
          <div className="title">{title}</div>
          <div className="meta">{range}</div>
        </div>
        <span className="chip chip-neutral">{t('today_cancelled')}</span>
      </li>
    )
  }

  const recorded = item.topicLogged
  if (item.isNext && !recorded) {
    return (
      <li className="agenda-row next">
        <div className="agenda-next-head">
          {time}
          <div className="grow">
            {item.startsInMinutes !== null ? (
              <span className="chip chip-info">{t('today_next_in', item.startsInMinutes)}</span>
            ) : null}
            <div className="title agenda-next-title">{title}</div>
            <div className="meta">
              {[range, item.examTitle ? t('today_exam', item.examTitle) : null]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
        </div>
        <div className="agenda-next-actions">
          <Link className="btn btn-primary btn-money" to={to} state={state}>
            <CheckIcon size={20} />
            {t('record_take_attendance')}
          </Link>
          {item.examId ? (
            <Link className="btn btn-tonal" to={paths.examMarks(item.examId)}>
              {t('today_marks')}
            </Link>
          ) : null}
        </div>
      </li>
    )
  }

  const line = recorded
    ? item.topic
    : item.examTitle
      ? t('today_exam', item.examTitle)
      : t('today_not_recorded')
  return (
    <li className="agenda-item">
      <Link className="agenda-row" to={to} state={state}>
        {time}
        <div className="grow">
          <div className="title">{title}</div>
          <div className="meta">{[range, line].filter(Boolean).join(' · ')}</div>
        </div>
        {recorded ? (
          <span className="chip chip-paid">
            <CheckIcon size={14} />
            {t('web_class_recorded')}
          </span>
        ) : null}
      </Link>
      {item.examId ? (
        <Link className="btn btn-tonal btn-small agenda-marks" to={paths.examMarks(item.examId)}>
          {t('today_marks')}
        </Link>
      ) : null}
    </li>
  )
}

function ToVerifyCard({ model }: { model: TodayModel }) {
  const { t, lang } = useT()
  return (
    <section className="card flush" aria-labelledby="today-verify">
      <div className="panel-head">
        <h2 id="today-verify">{t('today_to_verify_count', model.toVerifyCount)}</h2>
        <Link to={paths.verify()} className="btn btn-text btn-small">
          {t('web_today_review_all')}
        </Link>
      </div>
      {model.toVerify.length === 0 ? (
        <div className="meta" style={{ padding: '16px 20px' }}>
          {t('today_nothing_to_verify')}
        </div>
      ) : (
        <ul className="list">
          {model.toVerify.map((r) => {
            const name = reviewName(r)
            const period = r.children[0]?.period
            return (
              <li key={r.submissionId}>
                <Link className="row" to={paths.payment(r.submissionId)}>
                  <Avatar letter={initial(name)} />
                  <div className="grow">
                    <div className="title">{name}</div>
                    <div className="meta">
                      {[
                        r.batchName,
                        r.channelLabel,
                        period ? formatShortMonth(period, lang) : null,
                        ago(r.submittedAt, new Date(), t),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <div className="end">
                    <span className="amount">{r.totalAmount.format()}</span>
                    <span className="meta">
                      {r.comparison === 'matches'
                        ? t('today_matches_fee')
                        : r.comparison === 'short'
                          ? t('verify_line_short', r.difference.format())
                          : t('verify_line_over', r.difference.format())}
                    </span>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/**
 * What is owed, and how much of it is late. The bar's widths are the
 * server's `share` of the total, drawn as given; the "not late yet" part
 * has its own visible grey, so a bar that is mostly not-late reads so.
 */
function OutstandingCard({ model, dues }: { model: TodayModel; dues: DuesModel | null }) {
  const { t } = useT()
  const groups = dues
    ? BUCKET_ORDER.map((b) => dues.groups.find((g) => g.bucket === b)).filter(
        (g): g is DuesModel['groups'][number] => g !== undefined,
      )
    : []
  const count = (b: DuesBucket) => dues?.groups.find((g) => g.bucket === b)?.count ?? 0
  return (
    <section className="card owed-card" aria-labelledby="today-owed">
      <div className="owed-head">
        <h2 id="today-owed" className="label">
          {t('today_outstanding', model.outstanding.batchCount)}
        </h2>
        {model.outstanding.overdueStudents > 0 ? (
          <span className="chip chip-overdue">
            <WarningIcon size={14} />
            {t(
              'today_overdue',
              model.outstanding.overdue.format(),
              model.outstanding.overdueStudents,
            )}
          </span>
        ) : null}
      </div>
      <div className="hero-amount">{model.outstanding.total.format()}</div>
      {dues && dues.count > 0 ? (
        <p className="meta" style={{ marginTop: 0 }}>
          {t('web_today_students_owe', dues.count)}
        </p>
      ) : null}
      {groups.length > 0 ? (
        <>
          <div
            className="owed-bar"
            role="img"
            aria-label={t(
              'dues_bar_description',
              count('over_30'),
              count('late'),
              count('not_late'),
            )}
          >
            {groups.map((g) => (
              <span
                key={g.bucket}
                style={{ width: `${g.share}%`, background: DUES_SWATCH[g.bucket] }}
              />
            ))}
          </div>
          <ul className="legend owed-legend">
            {groups.map((g) => (
              <li key={g.bucket}>
                <span
                  className="swatch"
                  aria-hidden="true"
                  style={{ background: DUES_SWATCH[g.bucket] }}
                />
                <span className="grow">
                  {t('dues_legend', t(BUCKET_LABEL[g.bucket]), t('web_today_students_n', g.count))}
                </span>
                <span className="amount">{g.total.format()}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <Link className="btn btn-outline owed-link" to={paths.dues()}>
        {t('web_today_see_who_owes')}
      </Link>
    </section>
  )
}
