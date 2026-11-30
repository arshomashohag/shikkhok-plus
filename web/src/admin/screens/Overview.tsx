/**
 * The platform at a glance. First what needs a decision: each moderation
 * queue's length (the queues the server returned, `../counts.tsx`) and
 * the help tickets waiting on support, each linking to its list. Then
 * every figure the server aggregated; nothing here compares or derives a
 * figure, except the width of a bar, and the number beside the bar is
 * always written.
 */
import { formatDateTime } from '../../core/format'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { Link } from 'react-router'
import { Loading, Section, StaleBanner } from '../../ui/components'
import { ChevronIcon } from '../../ui/icons'
import { useQueueCounts, type QueueKind } from '../counts'
import { readOverview } from './api'
import { AdminFailure, AdminFrame, Stat } from './AdminFrame'
import { formatCount, PLATFORM_KEY, platformUsage, share } from './mappers'
import { adminPaths } from './paths'

export function AdminOverview() {
  const { t, lang } = useT()
  const { resource, reload } = useResource(() => readOverview(), [])

  if (resource.state === 'loading')
    return (
      <AdminFrame section="overview">
        <NeedsDecision helpOpen={null} helpWaiting={null} />
        <Loading rows={4} />
      </AdminFrame>
    )
  if (resource.state === 'failed')
    return (
      <AdminFailure
        section="overview"
        title={t('web_admin_tab_overview')}
        error={resource.error}
        onRetry={reload}
      />
    )

  const o = resource.data
  const n = formatCount
  return (
    <AdminFrame
      section="overview"
      subtitle={t('web_admin_generated', formatDateTime(o.generated_at, lang, true))}
      actions={
        <button
          type="button"
          className="btn btn-outline btn-small"
          disabled={resource.refreshing}
          onClick={reload}
        >
          {t('web_admin_refresh')}
        </button>
      }
    >
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      <NeedsDecision helpOpen={o.help_open} helpWaiting={o.help_answered} />
      <p className="banner admin-privacy">{t('web_admin_privacy_note')}</p>

      <Section title={t('web_admin_section_accounts')}>
        <div className="admin-stats">
          <Stat
            label={t('web_admin_accounts')}
            value={n(o.accounts)}
            sub={t('web_admin_accounts_sub')}
          />
          <Stat label={t('web_admin_active_7')} value={n(o.active_7_days)} />
          <Stat label={t('web_admin_active_30')} value={n(o.active_30_days)} />
          <Stat label={t('web_admin_new_7')} value={n(o.new_7_days)} />
          <Stat label={t('web_admin_new_30')} value={n(o.new_30_days)} />
        </div>
      </Section>

      <Section title={t('web_admin_section_roles')}>
        <div className="admin-stats">
          <Stat
            label={t('web_admin_role_teachers')}
            value={n(o.teachers)}
            sub={t('web_admin_role_teachers_sub')}
          />
          <Stat label={t('web_admin_role_centres')} value={n(o.centres)} />
          <Stat
            label={t('web_admin_role_centre_members')}
            value={n(o.centre_members)}
            sub={t('web_admin_role_centre_members_sub')}
          />
          <Stat
            label={t('web_admin_role_students')}
            value={n(o.students)}
            sub={t('web_admin_role_count_sub')}
          />
          <Stat
            label={t('web_admin_role_guardians')}
            value={n(o.guardians)}
            sub={t('web_admin_role_count_sub')}
          />
        </div>
      </Section>

      <Section title={t('web_admin_section_platforms')}>
        <div className="card">
          {platformUsage(o).map((p) => (
            <div key={p.platform} className="admin-platform">
              <div className="admin-platform-head">
                <span className="title">{t(PLATFORM_KEY[p.platform])}</span>
                <span className="meta">
                  {t('web_admin_platform_accounts', n(p.accounts), n(o.accounts))}
                </span>
              </div>
              <div className={`admin-bar ${p.platform}`} aria-hidden="true">
                <span style={{ width: `${share(p.accounts, o.accounts)}%` }} />
              </div>
              <span className="meta">
                {t('web_admin_platform_active', n(p.active7), n(p.active30))}
              </span>
            </div>
          ))}
          <dl className="kv admin-kv">
            <dt>{t('web_admin_both')}</dt>
            <dd>{n(o.both_platforms)}</dd>
            <dt>{t('web_admin_not_reported')}</dt>
            <dd>
              {n(o.no_platform)}
              <span className="help">{t('web_admin_not_reported_help')}</span>
            </dd>
          </dl>
        </div>
      </Section>

      <div className="dash dash-2 admin-pair">
        <Section title={t('web_admin_section_versions')}>
          <div className="card flush">
            {o.versions.length === 0 ? (
              <p className="meta admin-empty-line">{t('web_admin_no_versions')}</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('web_admin_col_app')}</th>
                      <th scope="col">{t('web_admin_col_version')}</th>
                      <th scope="col" className="num">
                        {t('web_admin_col_accounts')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {o.versions.map((v) => (
                      <tr key={`${v.platform}-${v.version}`}>
                        <td>{t(PLATFORM_KEY[v.platform])}</td>
                        <td className="mono">{v.version}</td>
                        <td className="num">{n(v.accounts)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Section>
        <Section title={t('web_admin_section_teaching')}>
          <div className="admin-stats two">
            <Stat label={t('web_admin_batches')} value={n(o.batches)} />
            <Stat label={t('web_admin_seats')} value={n(o.seats)} />
          </div>
        </Section>
      </div>

      {/* The "Pull reviews" measure (spec section 9): the server computes the
          figures and whether the bar is crossed; nothing is compared here. */}
      <Section title={t('web_admin_section_reviews')}>
        <div className="admin-stats two">
          <Stat
            label={t('web_admin_reviews_public')}
            value={n(o.hub_reviews_public)}
            sub={t('web_admin_reviews_public_sub')}
          />
          <Stat
            label={t('web_admin_reviews_reported')}
            value={n(o.hub_reviews_reported)}
            sub={t('web_admin_reviews_reported_sub')}
          />
        </div>
        {o.hub_reviews_pull_bar ? (
          <div className="banner" role="status">
            <strong>{t('web_admin_reviews_pull_bar')}</strong>
          </div>
        ) : null}
        <p className="meta admin-note">{t('web_admin_reviews_pull_bar_note')}</p>
      </Section>

      <Section title={t('web_admin_section_help')}>
        <div className="admin-stats three">
          <Stat
            label={t('web_admin_status_open')}
            value={n(o.help_open)}
            sub={t('web_admin_status_open_sub')}
            to={adminPaths.tickets({ status: 'open' })}
          />
          <Stat
            label={t('web_admin_status_answered')}
            value={n(o.help_answered)}
            sub={t('web_admin_status_answered_sub')}
            to={adminPaths.tickets({ status: 'answered' })}
          />
          <Stat
            label={t('web_admin_status_closed')}
            value={n(o.help_closed)}
            sub={t('web_admin_status_closed_sub')}
            to={adminPaths.tickets({ status: 'closed' })}
          />
        </div>
      </Section>
    </AdminFrame>
  )
}

const QUEUES: readonly { kind: QueueKind; label: string; go: string }[] = [
  { kind: 'report', label: 'web_admin_hub_tab_reports', go: 'web_admin_open_queue' },
  { kind: 'media', label: 'web_admin_hub_tab_media', go: 'web_admin_open_queue' },
  { kind: 'review', label: 'web_admin_queue_reviews_long', go: 'web_admin_open_queue' },
  { kind: 'listing', label: 'web_admin_queue_suspended_long', go: 'web_admin_review_suspended' },
]

/** One queue's card: its count ("—" until known), linking to the queue. */
function QueueCard({
  to,
  label,
  value,
  sub,
  go,
}: {
  to: string
  label: string
  value: number | null
  sub?: string
  go: string
}) {
  const { t } = useT()
  return (
    <Link className="card kpi admin-qcard" to={to}>
      <span className="label">{label}</span>
      <span className="figure">
        {value === null ? (
          <>
            <span aria-hidden="true">—</span>
            <span className="visually-hidden">{t('web_admin_count_unknown')}</span>
          </>
        ) : (
          formatCount(value)
        )}
      </span>
      {sub ? <span className="meta">{sub}</span> : null}
      <span className="admin-qcard-go">
        {go}
        <ChevronIcon size={16} />
      </span>
    </Link>
  )
}

/** What waits on an administrator: the four queues and the open help tickets. */
function NeedsDecision({
  helpOpen,
  helpWaiting,
}: {
  helpOpen: number | null
  helpWaiting: number | null
}) {
  const { t } = useT()
  const { counts } = useQueueCounts()
  return (
    <Section
      title={t('web_admin_needs_decision')}
      aside={<span className="meta">{t('web_admin_needs_decision_sub')}</span>}
    >
      <div className="admin-qgrid">
        {QUEUES.map((q) => (
          <QueueCard
            key={q.kind}
            to={adminPaths.hub(q.kind)}
            label={t(q.label)}
            value={counts[q.kind]}
            sub={q.kind === 'listing' ? t('web_admin_queue_not_waiting') : undefined}
            go={t(q.go)}
          />
        ))}
        <QueueCard
          to={adminPaths.tickets({ status: 'open' })}
          label={t('web_admin_help_open_card')}
          value={helpOpen}
          sub={
            helpWaiting === null
              ? undefined
              : t('web_admin_help_waiting_person', formatCount(helpWaiting))
          }
          go={t('web_admin_open_help_desk')}
        />
      </div>
    </Section>
  )
}
