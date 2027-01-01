/**
 * T5 · Cross-batch dues. Who owes, sorted by how late, across every batch.
 *
 * Membership and grouping are the server's: a row is here because its
 * outstanding balance is not zero, which the server decided, and its
 * bucket is the one the server assigned [PU-7.2]. The filters only hide
 * rows the server already sent, and a group's total stays the server's
 * total for everyone in it, which the screen says in words.
 *
 * **Every row opens the student's seat** (`/seats/:enrollmentId/fees`),
 * where the teacher records cash or reads the fee history; the names
 * travel in navigation state, never in the URL. A wide window also
 * records a payment from the row, starting at the server's outstanding.
 *
 * **Who a reminder reaches is the server's too**: "Remind N late students"
 * sends to the seats the server marked `remindable` — whatever filter is
 * on screen — and its count is the server's `summary.remindable`. A
 * reminder arrives in the app, never as an SMS, and it needs a connection
 * and a fresh read, so the button is held back offline or while the
 * figures on screen could not be refreshed. Reminders stay bulk: there is
 * no per-student reminder.
 */
import { useCallback, useId, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { readDues } from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { ago, formatMonthYear, formatShortMonth, initial, type Lang } from '../../core/format'
import type { Money } from '../../core/money'
import { useOnline, useResource } from '../../core/useResource'
import { useWide } from '../../core/useWide'
import { useT } from '../../i18n/i18n'
import {
  Avatar,
  ErrorCard,
  FeeChip,
  InfoButton,
  ListRow,
  ListSection,
  Loading,
  Sheet,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../ui/components'
import { BellIcon } from '../../ui/icons'
import { BUCKET_ORDER, duesChip, mapDues, type DuesBucket, type DuesRow } from './mappers'
import { paths, seatState } from './paths'
import { sendReminders } from './students/api'
import { MoneyTabs } from './money/MoneyTabs'
import { RecordPaymentSheet } from './money/RecordPaymentSheet'

const BUCKET_LABEL: Record<DuesBucket, string> = {
  over_30: 'dues_group_over_30',
  late: 'dues_group_late',
  not_late: 'dues_group_not_late',
}

/** Each bucket's swatch, all three visible against the card. */
const SWATCH: Record<DuesBucket, string> = {
  over_30: 'var(--overdue-fill)',
  late: 'var(--late-swatch)',
  not_late: 'var(--due-swatch)',
}

/** "Jul–Nov 2026", "Dec 2025–Jan 2026" or "Nov 2026": the months owed, with the year. */
export function monthRange(row: DuesRow, lang: Lang): string | null {
  const { oldestPeriod: from, latestPeriod: to } = row
  if (!to) return from ? formatMonthYear(from, lang) : null
  if (!from || from === to) return formatMonthYear(to, lang)
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  return `${sameYear ? formatShortMonth(from, lang) : formatMonthYear(from, lang)}–${formatMonthYear(to, lang)}`
}

interface Group {
  bucket: DuesBucket
  rows: DuesRow[]
  /** The server's figures for everyone in the group, whatever the filter. */
  total: Money | null
  count: number
}

export function Dues() {
  const { t, message, plural } = useT()
  const { resource, reload } = useResource((signal) => readDues(signal).then(mapDues), [])
  const [lateOnly, setLateOnly] = useState(false)
  const [notReminded, setNotReminded] = useState(false)
  const [batchId, setBatchId] = useState('')
  const [query, setQuery] = useState('')
  const online = useOnline()
  const wide = useWide()
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [recording, setRecording] = useState<DuesRow | null>(null)
  const [snack, setSnack] = useState<string | null>(null)
  const dismiss = useCallback(() => setSnack(null), [])
  const batchFilterId = useId()
  const searchId = useId()

  const batches = useMemo(() => {
    if (resource.state !== 'loaded') return []
    const seen = new Map<string, string>()
    for (const r of resource.data.rows) seen.set(r.batchId, r.batchName)
    return [...seen].map(([id, name]) => ({ id, name }))
  }, [resource])

  const grouped = useMemo<Group[]>(() => {
    if (resource.state !== 'loaded') return []
    const needle = query.trim().toLocaleLowerCase()
    const rows = resource.data.rows.filter(
      (r) =>
        (!lateOnly || r.bucket !== 'not_late') &&
        (!notReminded || r.lastRemindedAt === null) &&
        (!batchId || r.batchId === batchId) &&
        (!needle || r.displayName.toLocaleLowerCase().includes(needle)),
    )
    return BUCKET_ORDER.map((bucket) => {
      const g = resource.data.groups.find((x) => x.bucket === bucket)
      return {
        bucket,
        rows: rows.filter((r) => r.bucket === bucket),
        total: g?.total ?? null,
        count: g?.count ?? 0,
      }
    }).filter((g) => g.rows.length > 0)
  }, [resource, lateOnly, notReminded, batchId, query])

  const header = (subtitle?: string) => (
    <>
      <TopBar title={t('dues_title')} subtitle={subtitle} />
      <MoneyTabs />
    </>
  )

  if (resource.state === 'loading') {
    return (
      <>
        {header()}
        <Loading rows={4} />
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        {header()}
        <ErrorCard title={t('dues_title')} error={resource.error} onRetry={reload} />
      </>
    )
  }

  const model = resource.data
  const filtered = lateOnly || notReminded || batchId !== '' || query.trim() !== ''

  async function remind() {
    // The seats the server marked, not the ones a filter leaves on screen.
    const targets = model.rows.filter((r) => r.remindable).map((r) => r.enrollmentId)
    if (targets.length === 0) return
    setSending(true)
    try {
      const result = await sendReminders(targets)
      setConfirming(false)
      setSnack(plural('dues_remind_sent', result.sent))
      reload()
    } catch (e) {
      setConfirming(false)
      setSnack(
        e instanceof ApiError && e.offline
          ? t('web_dues_remind_offline')
          : message(e instanceof ApiError ? e.messageKey : 'error.unexpected'),
      )
    } finally {
      setSending(false)
    }
  }

  if (model.count === 0) {
    return (
      <>
        {header()}
        <div className="card empty dues-empty">
          <h2>{t('dues_empty_title')}</h2>
          <p className="meta">{t('dues_nobody_owes')}</p>
          <Link className="btn btn-outline" to={paths.collections()}>
            {t('web_dues_see_month')}
          </Link>
        </div>
      </>
    )
  }

  const remindDisabled = !online || sending || resource.error !== null || resource.refreshing
  const remindButton = (className: string) => (
    <button
      type="button"
      className={className}
      disabled={remindDisabled}
      onClick={() => setConfirming(true)}
    >
      <BellIcon />
      {plural('dues_remind_button', model.remindable)}
    </button>
  )

  const filters = (
    <div className="dues-filters">
      <div className="chips" role="group" aria-label={t('web_dues_filters')}>
        {batches.length > 1 ? (
          <>
            <label className="visually-hidden" htmlFor={batchFilterId}>
              {t('web_dues_batch_filter')}
            </label>
            <select
              id={batchFilterId}
              className="chip chip-filter dues-batch"
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
            >
              <option value="">{t('dues_filter_all_batches')}</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </>
        ) : null}
        <button
          type="button"
          className="chip chip-filter"
          aria-pressed={lateOnly}
          onClick={() => setLateOnly((v) => !v)}
        >
          {t('dues_filter_late')}
        </button>
        <button
          type="button"
          className="chip chip-filter"
          aria-pressed={notReminded}
          onClick={() => setNotReminded((v) => !v)}
        >
          {t('dues_filter_not_reminded')}
        </button>
      </div>
      {wide ? (
        <>
          <label className="visually-hidden" htmlFor={searchId}>
            {t('web_dues_search')}
          </label>
          <input
            id={searchId}
            className="search"
            type="search"
            placeholder={t('web_dues_search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </>
      ) : null}
    </div>
  )

  return (
    <>
      {header(
        t(
          'dues_subtitle_updated',
          plural('dues_students', model.count),
          ago(resource.loadedAt.toISOString(), new Date(), t),
        ),
      )}
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}

      <section
        className={wide ? 'card dues-summary' : 'card'}
        style={{ marginTop: resource.error ? 12 : 0 }}
        aria-labelledby="dues-owed"
      >
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="label" id="dues-owed">
              {t('dues_owed_to_you')}
            </span>
            <span className="meta">{plural('dues_students', model.count)}</span>
          </div>
          <div className="hero-amount">{model.total.format()}</div>
        </div>
        <div>
          <div
            className="progress-bar"
            role="img"
            aria-label={t(
              'dues_bar_description',
              ...BUCKET_ORDER.map((b) => model.groups.find((g) => g.bucket === b)?.count ?? 0),
            )}
          >
            {BUCKET_ORDER.map((b) => {
              const g = model.groups.find((x) => x.bucket === b)
              // `share` is the server's percentage of the total; drawn, not computed.
              return g ? (
                <span key={b} style={{ width: `${g.share}%`, background: SWATCH[b] }} />
              ) : null
            })}
          </div>
          <ul className="legend">
            {BUCKET_ORDER.map((b) => {
              const g = model.groups.find((x) => x.bucket === b)
              if (!g) return null
              return (
                <li key={b}>
                  <span className="swatch" style={{ background: SWATCH[b] }} />
                  <span className="grow">{t('dues_legend', t(BUCKET_LABEL[b]), g.count)}</span>
                  <span className="amount">{g.total.format()}</span>
                </li>
              )
            })}
          </ul>
        </div>
      </section>

      {wide ? (
        <section className="card flush" style={{ marginTop: 24 }} aria-label={t('dues_title')}>
          <div className="toolbar">
            {filters}
            {model.remindable > 0 ? (
              <>
                {remindButton('btn btn-primary')}
                <InfoButton text={t('dues_remind_where')} label={t('dues_remind_info')} />
              </>
            ) : null}
          </div>
          {grouped.length === 0 ? (
            <p className="meta" style={{ padding: '16px 20px', margin: 0 }}>
              {t('dues_filter_empty')}
            </p>
          ) : (
            <DuesTable groups={grouped} onRecord={setRecording} />
          )}
          <p className="meta dues-note">
            {filtered ? `${t('web_dues_totals_note')} ` : ''}
            {model.remindable > 0 && !online ? t('web_dues_remind_offline') : ''}
          </p>
        </section>
      ) : (
        <>
          <div style={{ marginTop: 16 }}>{filters}</div>

          {grouped.length === 0 ? (
            <p className="meta" style={{ marginTop: 16 }}>
              {t('dues_filter_empty')}
            </p>
          ) : (
            grouped.map((g) => <DuesGroup key={g.bucket} group={g} />)
          )}
          {filtered && grouped.length > 0 ? (
            <p className="meta">{t('web_dues_totals_note')}</p>
          ) : null}

          {model.remindable > 0 ? (
            <div className="action-bar">
              {/* Where a reminder goes is one tap away (declutter); the
                  confirmation says it again before anything is sent. */}
              <div className="remind-row">
                {remindButton('btn btn-primary btn-money')}
                <InfoButton text={t('dues_remind_where')} label={t('dues_remind_info')} />
              </div>
              {online ? null : (
                <p className="meta" style={{ textAlign: 'center', margin: '8px 0 0' }}>
                  {t('web_dues_remind_offline')}
                </p>
              )}
            </div>
          ) : null}
        </>
      )}
      {confirming ? (
        <RemindSheet
          rows={model.rows}
          count={model.remindable}
          sending={sending}
          online={online}
          onSend={() => void remind()}
          onClose={() => setConfirming(false)}
        />
      ) : null}
      {recording ? (
        <RecordPaymentSheet
          enrollmentId={recording.enrollmentId}
          name={[recording.displayName, recording.batchName].join(' · ')}
          owed={recording.outstanding}
          onClose={() => setRecording(null)}
          onRecorded={() => {
            setRecording(null)
            setSnack(t('fees_record_done'))
            reload()
          }}
        />
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={dismiss} /> : null}
    </>
  )
}

/**
 * "Remind N late students?": who it reaches, by the server's buckets,
 * and where it arrives — in the app, never as an SMS.
 */
function RemindSheet({
  rows,
  count,
  sending,
  online,
  onSend,
  onClose,
}: {
  rows: DuesRow[]
  count: number
  sending: boolean
  online: boolean
  onSend: () => void
  onClose: () => void
}) {
  const { t, plural } = useT()
  const reach = BUCKET_ORDER.map((bucket) => ({
    bucket,
    n: rows.filter((r) => r.remindable && r.bucket === bucket).length,
  })).filter((x) => x.n > 0)
  return (
    <Sheet title={plural('dues_remind_confirm_title', count)} onClose={onClose}>
      <p className="meta" style={{ marginTop: 0 }}>
        {t('dues_remind_confirm_body')}
      </p>
      {reach.length > 0 ? (
        <ul className="chips dues-reach" aria-label={t('web_dues_remind_reach')}>
          {reach.map((x) => (
            <li key={x.bucket} className="chip chip-neutral">
              {t('dues_legend', t(BUCKET_LABEL[x.bucket]), x.n)}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="banner" role="note">
        <BellIcon />
        <span>{t('web_dues_remind_channel')}</span>
      </div>
      <div className="button-row money-stack">
        <button
          type="button"
          className="btn btn-primary btn-money"
          disabled={sending || !online}
          onClick={onSend}
        >
          {t('dues_remind_send')}
        </button>
        <button type="button" className="btn btn-text btn-money" onClick={onClose}>
          {t('web_dues_not_now')}
        </button>
      </div>
    </Sheet>
  )
}

/** A phone's group: its heading with the server's figures, then a row per seat. */
function DuesGroup({ group }: { group: Group }) {
  const { t, plural } = useT()
  return (
    <ListSection
      title={t(BUCKET_LABEL[group.bucket])}
      // The server's count and total for everyone in the group, whatever
      // the filter, so no count pill: it would sit over fewer rows.
      action={
        group.total ? (
          <span className="meta">
            {t('web_dues_group_total', plural('dues_students', group.count), group.total.format())}
          </span>
        ) : null
      }
    >
      {group.rows.map((r) => (
        <DuesRowItem key={r.enrollmentId} row={r} />
      ))}
    </ListSection>
  )
}

/**
 * One seat on a phone: who, in which batch; the amount and how late. One
 * meta line, the batch, which tells two rows for one student apart; the
 * months and the last reminder are on the seat, a tap away (declutter).
 * "Never reminded" on a late row stays, as its exception line.
 */
function DuesRowItem({ row }: { row: DuesRow }) {
  const { t } = useT()
  return (
    <ListRow
      to={paths.seatFees(row.enrollmentId)}
      state={seatState(row.displayName, row.batchName)}
      leading={<Avatar letter={initial(row.displayName)} />}
      primary={row.displayName}
      meta={row.batchName}
      flag={!row.lastRemindedAt && row.bucket !== 'not_late' ? t('dues_never_reminded') : null}
      trailing={
        <>
          <span className="amount">{row.outstanding.format()}</span>
          <FeeChip chip={duesChip(row)} />
        </>
      }
    />
  )
}

/**
 * The wide-window form: one table, the server's buckets as group rows,
 * each with the server's total for it; the name opens the seat.
 */
function DuesTable({ groups, onRecord }: { groups: Group[]; onRecord: (row: DuesRow) => void }) {
  const { t, lang, plural } = useT()
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">{t('web_dues_col_student')}</th>
            <th scope="col">{t('web_dues_col_batch')}</th>
            <th scope="col">{t('web_dues_col_months')}</th>
            <th scope="col">{t('web_dues_col_reminded')}</th>
            <th scope="col" className="num">
              {t('web_dues_col_owed')}
            </th>
            <th scope="col">{t('web_dues_col_late')}</th>
            <th scope="col">
              <span className="visually-hidden">{t('web_dues_col_actions')}</span>
            </th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.bucket}>
            <tr className="group">
              <th scope="rowgroup" colSpan={4}>
                {t(BUCKET_LABEL[g.bucket])}
              </th>
              <td className="num">
                {g.total
                  ? t('web_dues_group_total', plural('dues_students', g.count), g.total.format())
                  : ''}
              </td>
              <td colSpan={2} />
            </tr>
            {g.rows.map((r) => (
              <tr key={r.enrollmentId}>
                <td>
                  <Link
                    className="title"
                    to={paths.seatFees(r.enrollmentId)}
                    state={seatState(r.displayName, r.batchName)}
                  >
                    {r.displayName}
                  </Link>
                </td>
                <td>{r.batchName}</td>
                <td>{monthRange(r, lang) ?? '—'}</td>
                <td>
                  {r.lastRemindedAt ? (
                    <span className="meta">{ago(r.lastRemindedAt, new Date(), t)}</span>
                  ) : r.bucket !== 'not_late' ? (
                    <span className="meta danger">{t('web_dues_never')}</span>
                  ) : (
                    <span className="meta">—</span>
                  )}
                </td>
                <td className="num amount">{r.outstanding.format()}</td>
                <td>
                  <FeeChip chip={duesChip(r)} />
                </td>
                <td>
                  <button
                    type="button"
                    className="btn btn-text btn-small"
                    aria-label={t('web_dues_record_for', r.displayName)}
                    onClick={() => onRecord(r)}
                  >
                    {t('fees_record_payment')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}
