/**
 * Staff, the first half of Staff & payroll: a centre's records of the
 * people it employs, with what they do, how they are paid and whether
 * they use the app.
 *
 * A record grants nothing, and app access is given in one place only:
 * Members, which this screen links to. Adding and editing a record are
 * screens of their own (`StaffForm.tsx`). Every rule is the server's;
 * the filter only sorts what it sent by the kind and status it named.
 */
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { listStaff, type Schemas } from '../../../api/endpoints'
import { initial } from '../../../core/format'
import { Money } from '../../../core/money'
import { useResource } from '../../../core/useResource'
import { useWide } from '../../../core/useWide'
import { useT } from '../../../i18n/i18n'
import {
  Avatar,
  EmptyState,
  ErrorCard,
  Loading,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../../ui/components'
import { ChevronIcon, PlusIcon } from '../../../ui/icons'
import { formatDayYear } from '../money/format'
import { Badge, StaffPayrollTabs } from './centreUi'
import { accessKey } from './staffForm'

type Row = Schemas['StaffResponse']
type Filter = 'all' | 'teacher' | 'other' | 'left'
const FILTERS: readonly Filter[] = ['all', 'teacher', 'other', 'left']

/** One line of pay terms, from the server's basis and rate. */
function payLine(row: Row, t: (k: string, ...a: (string | number)[]) => string): string {
  if (row.pay_basis === 'none' || !row.pay_rate) return t('staff_pay_none')
  return t(`staff_pay_${row.pay_basis}`, Money.fromWire(row.pay_rate).format())
}

const inFilter = (row: Row, f: Filter) =>
  f === 'all'
    ? true
    : f === 'left'
      ? row.status === 'left'
      : row.status !== 'left' && row.kind === f

/** Where someone's access stands, or when they left, as a badge. */
function StateBadge({ row }: { row: Row }) {
  const { t, lang } = useT()
  if (row.status === 'left')
    return (
      <Badge tone="chip-neutral">
        {row.left_on
          ? t('staff_status_left', formatDayYear(row.left_on, lang))
          : t('web_staff_left')}
      </Badge>
    )
  const tone =
    row.access === 'active'
      ? 'chip-paid'
      : row.access === 'invited'
        ? 'chip-partial'
        : 'chip-neutral'
  return <Badge tone={tone}>{t(accessKey(row))}</Badge>
}

export function Staff() {
  const { t } = useT()
  const wide = useWide()
  const navigate = useNavigate()
  const location = useLocation()
  const { resource, reload } = useResource((signal) => listStaff(signal), [])
  const [filter, setFilter] = useState<Filter>('all')
  // A form that saved hands its sentence back through navigation state.
  const [snack, setSnack] = useState<string | null>(
    () => (location.state as { snack?: string } | null)?.snack ?? null,
  )
  // Said once: a reload or a return through history does not repeat it.
  useEffect(() => {
    if ((location.state as { snack?: string } | null)?.snack)
      navigate(location.pathname, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={3} />
  else if (resource.state === 'failed')
    body = <ErrorCard title={t('staff_title')} error={resource.error} onRetry={reload} />
  else if (resource.data.length === 0)
    body = <EmptyState title={t('staff_title')} body={t('web_staff_empty')} />
  else {
    const rows = resource.data.filter((r) => inFilter(r, filter))
    body = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        <div className="chips" role="group" aria-label={t('web_staff_filter')}>
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              className="chip chip-filter"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {t(`web_staff_filter_${f}`, resource.data.filter((r) => inFilter(r, f)).length)}
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <p className="meta">{t('web_staff_filter_empty')}</p>
        ) : (
          <ul className="card flush list centre-people" aria-label={t('web_staff_list')}>
            {rows.map((row) => (
              <li key={row.staff_id}>
                <Link
                  className="row"
                  to={`/centre-staff/${encodeURIComponent(row.staff_id)}`}
                  aria-label={t('web_staff_open_named', row.display_name)}
                >
                  <Avatar letter={initial(row.display_name)} />
                  <span className="grow">
                    <span className="title">{row.display_name}</span>
                    <span className="meta centre-block">
                      {[
                        row.kind === 'other'
                          ? (row.role_label ?? t('staff_kind_other'))
                          : t('staff_kind_teacher'),
                        payLine(row, t),
                      ].join(' · ')}
                    </span>
                    <span className="centre-block">
                      <StateBadge row={row} />
                    </span>
                  </span>
                  <ChevronIcon />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </>
    )
  }

  return (
    <>
      <TopBar
        title={t('web_nav_staff_payroll')}
        back={wide ? undefined : '/more'}
        actions={
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => navigate('/centre-staff/new')}
          >
            <PlusIcon size={18} />
            {t('web_staff_add')}
          </button>
        }
      />
      <StaffPayrollTabs />
      <p className="meta">
        {t('web_staff_intro')} <Link to="/centre-members">{t('web_nav_members')}</Link>
      </p>
      {body}
      {snack ? <Snackbar text={snack} onDismiss={() => setSnack(null)} /> : null}
    </>
  )
}
