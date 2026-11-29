/**
 * G3 · Progress in one batch, for a student or a guardian [v2]: ONE
 * screen, where there used to be two (this table and a seat dashboard,
 * whose path now lands here).
 *
 * - A guardian first sees the server's one-sentence run ("Marks went up
 *   in each of the last 4 tests, from 31 to 44 out of 50. Now above the
 *   batch average."). The server has no student twin of that endpoint, so
 *   a student sees the rest without it.
 * - **Marks over time**: a line of the marks the server sent against the
 *   batch average it sent, oldest first, with a table holding the same
 *   figures one tap away. An absence is never plotted as a zero.
 * - **Attendance**: the dashboard's tile, the server's percent and counts.
 * - **Exams**: every exam in the server's order, each opening its
 *   marksheet.
 *
 * Nothing is computed beyond placing the server's numbers on the chart.
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { formatMark, formatShortDate } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { EmptyState, ErrorCard, Loading, TopBar } from '../../../ui/components'
import { mapDashboard, type Dashboard } from '../../teacher/money/dashboard'
import { familyPaths, type Reader } from '../reader'
import { readFamilyDashboard, readProgress, readProgressSummary } from './api'
import {
  formatAverage,
  mapProgress,
  mapSummary,
  RESULT_STATE_LABEL,
  type ProgressRow,
  type ProgressSummary,
} from './mappers'
import { useSeatId, useSeatIdentity } from './seat'

async function load(reader: Reader, seat: string, signal?: AbortSignal) {
  const [rows, summary, dashboard] = await Promise.all([
    readProgress(reader, seat, signal).then(mapProgress),
    reader === 'child'
      ? readProgressSummary(seat, signal).then(mapSummary, () => null)
      : Promise.resolve(null),
    // Attendance is a second read; without it the marks still stand.
    readFamilyDashboard(reader, seat, '6m', signal).then(mapDashboard, () => null),
  ])
  return { rows, summary, dashboard }
}

export function ProgressScreen({ reader }: { reader: Reader }) {
  const seat = useSeatId()
  const { t } = useT()
  const identity = useSeatIdentity(reader, seat)
  const title = identity?.childName
    ? t('progress_of_child', identity.childName)
    : t('web_progress_yours')
  const subtitle =
    [identity?.childName, identity?.batchName, identity?.teacherName].filter(Boolean).join(' · ') ||
    undefined
  const { resource, reload } = useResource((signal) => load(reader, seat, signal), [reader, seat])

  return (
    <>
      <TopBar title={title} subtitle={subtitle} back={familyPaths.batch(reader, seat)} />
      {resource.state === 'loading' ? (
        <Loading rows={4} />
      ) : resource.state === 'failed' ? (
        <ErrorCard title={t('dashboard_load_failed')} error={resource.error} onRetry={reload} />
      ) : resource.data.rows.length === 0 ? (
        <>
          <EmptyState title={t('progress_empty')} body={t('student_results_empty')} />
          {resource.data.dashboard ? <Attendance d={resource.data.dashboard} /> : null}
        </>
      ) : (
        <>
          {resource.data.summary ? <SummaryCard summary={resource.data.summary} /> : null}
          <MarksOverTime rows={resource.data.rows} who={identity?.childName ?? null} />
          {resource.data.dashboard ? <Attendance d={resource.data.dashboard} /> : null}
          <h2 className="fb-section-title">{t('dashboard_exams_title')}</h2>
          <ProgressTable reader={reader} seat={seat} rows={resource.data.rows} />
        </>
      )}
    </>
  )
}

/** The server's run, worded. Exported for its test. */
export function summaryText(
  s: ProgressSummary,
  t: (key: string, ...args: (string | number)[]) => string,
): string {
  const key =
    s.direction === 'up'
      ? 'web_fb_summary_up'
      : s.direction === 'down'
        ? 'web_fb_summary_down'
        : 'web_fb_summary_same'
  const run = t(key, s.run, formatMark(s.firstMarks), formatMark(s.lastMarks), s.totalMarks)
  if (s.aboveAverage === null) return run
  return `${run} ${t(s.aboveAverage ? 'web_fb_above_average' : 'web_fb_below_average')}`
}

function SummaryCard({ summary }: { summary: ProgressSummary }) {
  const { t } = useT()
  return (
    <section className="card" style={{ marginBottom: 12 }} aria-label={t('web_progress_summary')}>
      <p style={{ margin: 0 }}>{summaryText(summary, t)}</p>
    </section>
  )
}

/** Oldest first: the order a line over time reads in. */
function chronological(rows: ProgressRow[]): ProgressRow[] {
  return [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

const W = 320
const H = 160
const PAD = 16

/** A point's place: the server's mark as a share of the exam's own total. */
function y(value: number, total: number): number {
  const share = total > 0 ? Math.max(0, Math.min(1, value / total)) : 0
  return PAD + (1 - share) * (H - 2 * PAD)
}

function MarksOverTime({ rows, who }: { rows: ProgressRow[]; who: string | null }) {
  const { t, lang } = useT()
  const [asTable, setAsTable] = useState(false)
  const series = chronological(rows)
  const step = series.length > 1 ? (W - 2 * PAD) / (series.length - 1) : 0
  const x = (i: number) => (series.length > 1 ? PAD + i * step : W / 2)
  const line = (pick: (r: ProgressRow) => number | null) =>
    series
      .map((r, i) => {
        const v = pick(r)
        return v === null ? null : `${x(i)},${y(v, r.totalMarks)}`
      })
      .filter(Boolean)
      .join(' ')
  const mine = line((r) => r.marks)
  const average = line((r) => r.batchAverage)
  const youLabel = who ?? t('web_progress_you')

  return (
    <section className="card progress-chart" aria-labelledby="pc-h">
      <div className="progress-chart-head">
        <h2 id="pc-h" className="title" style={{ margin: 0 }}>
          {t('web_progress_marks_over_time')}
        </h2>
        <button
          type="button"
          className="btn btn-text btn-small"
          aria-pressed={asTable}
          onClick={() => setAsTable((v) => !v)}
        >
          {t('web_progress_show_table')}
        </button>
      </div>
      {asTable ? (
        <table className="fb-table">
          <caption className="visually-hidden">{t('web_progress_marks_over_time')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('web_fb_col_test')}</th>
              <th scope="col">{youLabel}</th>
              <th scope="col">{t('web_progress_average')}</th>
            </tr>
          </thead>
          <tbody>
            {series.map((r) => (
              <tr key={r.examId}>
                <th scope="row">
                  {r.title}
                  <span className="meta" style={{ display: 'block' }}>
                    {formatShortDate(r.date, lang)}
                  </span>
                </th>
                <td>
                  {r.marks !== null
                    ? `${formatMark(r.marks)}${t('student_out_of', r.totalMarks)}`
                    : t(RESULT_STATE_LABEL[r.state])}
                </td>
                <td>{r.batchAverage !== null ? formatAverage(r.batchAverage) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <svg
            className="progress-svg"
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={t('web_progress_chart_label', series.length)}
          >
            <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} className="axis" />
            <line x1={PAD} y1={PAD} x2={W - PAD} y2={PAD} className="grid" />
            {average ? <polyline points={average} className="avg" /> : null}
            {mine ? <polyline points={mine} className="mine" /> : null}
            {series.map((r, i) =>
              r.marks !== null ? (
                <circle key={r.examId} cx={x(i)} cy={y(r.marks, r.totalMarks)} r={4} />
              ) : null,
            )}
          </svg>
          <p className="progress-legend meta">
            <span className="key mine" aria-hidden="true" />
            {youLabel}
            <span className="key avg" aria-hidden="true" />
            {t('web_progress_average')}
          </p>
        </>
      )}
    </section>
  )
}

function Attendance({ d }: { d: Dashboard }) {
  const { t } = useT()
  return (
    <section className="card progress-attendance" aria-labelledby="pa-h">
      <h2 id="pa-h" className="title" style={{ margin: 0 }}>
        {t('dashboard_tile_attendance')}
      </h2>
      <p className="hero-amount" style={{ margin: '4px 0' }}>
        {d.attendancePercent === null ? '–' : `${d.attendancePercent}%`}
      </p>
      <p className="meta" style={{ margin: 0 }}>
        {t('web_progress_present_of', d.present, d.held)}
      </p>
    </section>
  )
}

function ProgressTable({
  reader,
  seat,
  rows,
}: {
  reader: Reader
  seat: string
  rows: ProgressRow[]
}) {
  const { t, lang } = useT()
  return (
    <div className="card flush">
      <table className="fb-table">
        <thead>
          <tr>
            <th scope="col">{t('web_fb_col_test')}</th>
            <th scope="col">{t('progress_marks')}</th>
            <th scope="col">{t('web_fb_col_rank')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.examId}>
              <th scope="row">
                <Link to={familyPaths.marksheet(reader, seat, r.examId)}>{r.title}</Link>
                <span className="meta" style={{ display: 'block' }}>
                  {[r.subjectName, formatShortDate(r.date, lang)].filter(Boolean).join(' · ')}
                  {r.batchAverage !== null
                    ? ` · ${t('web_fb_batch_average', formatAverage(r.batchAverage))}`
                    : ''}
                </span>
              </th>
              <td>
                {r.marks !== null ? (
                  <>
                    <strong>{formatMark(r.marks)}</strong>
                    <span className="meta">{t('student_out_of', r.totalMarks)}</span>
                  </>
                ) : (
                  <span className="meta">{t(RESULT_STATE_LABEL[r.state])}</span>
                )}
              </td>
              <td>
                {r.rank !== null && r.rankedOutOf !== null
                  ? t('web_fb_rank_of', r.rank, r.rankedOutOf)
                  : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
