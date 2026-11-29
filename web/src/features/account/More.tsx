/**
 * More [v2]: who is signed in (the card opens Edit profile), switching
 * role when the account has more than one, then short groups:
 *
 * - **Activity**: notifications, the join requests the reader sent (while
 *   the server lists any) [H5], invitations, and for a guardian their
 *   children and their reviews.
 * - The teacher's own tools: workspaces and "Open a coaching centre"
 *   (offered only to accounts that teach), name consent, getting paid,
 *   the hub and records.
 * - **Account and app**: Settings (language, display, sign-in and
 *   security), the help centre with its new replies, and Install app in a
 *   browser that can install it.
 * - Sign out, which asks first, and Delete account.
 *
 * Rows that change the account need a connection and say so offline,
 * as Android's `more_needs_connection` rows do. Counts are the server's
 * and wear the calm info style, not the overdue red.
 */
import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { formatPhone, initial } from '../../core/format'
import { useOnline } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { usePwa } from '../../pwa/pwa'
import { useReadySession } from '../../session/session'
import { Avatar, Section, Sheet, TopBar } from '../../ui/components'
import {
  BellIcon,
  ChevronIcon,
  DownloadIcon,
  LayersIcon,
  LogOutIcon,
  HelpIcon,
  MailIcon,
  SettingsIcon,
  StarIcon,
  SwapIcon,
  UsersIcon,
  WalletIcon,
  WarningIcon,
} from '../../ui/icons'
import { paths } from '../teacher/paths'
import { accountPaths, reviewPaths } from '../family/reader'
import { useUnreadCount } from './area/unread'
import { helpPaths, useNewReplies } from '../help'
import { WorkspaceSection } from './Workspaces'
import { NameConsent } from '../teacher/hub/NameConsent'
import { MfaEntry } from './security'
import { useHasEnquiries } from './MyEnquiries'
import './more.css'

/** One More row: a link when there is somewhere to go, else greyed with why. */
function Row({
  to,
  icon,
  title,
  sub,
  disabled,
  badge,
  danger,
}: {
  to: string
  icon: React.ReactNode
  title: string
  sub?: string | null
  disabled?: string | null
  badge?: React.ReactNode
  danger?: boolean
}) {
  const content = (
    <>
      {icon}
      <span className="grow">
        <span className={danger ? 'title more-danger' : 'title'}>{title}</span>
        {sub ? (
          <>
            <br />
            <span className="meta">{sub}</span>
          </>
        ) : null}
        {disabled ? (
          <>
            <br />
            <span className="meta">{disabled}</span>
          </>
        ) : null}
      </span>
      {badge}
      <ChevronIcon />
    </>
  )
  return (
    <li>
      {disabled ? (
        <span className="row" aria-disabled="true" style={{ opacity: 0.55 }}>
          {content}
        </span>
      ) : (
        <Link className="row" to={to}>
          {content}
        </Link>
      )}
    </li>
  )
}

function Count({ n, label }: { n: number | null | undefined; label: string }) {
  return n ? (
    <span className="chip chip-recommended" aria-label={label}>
      {n}
    </span>
  ) : null
}

export function More() {
  const { t } = useT()
  const { session, signOut, chooseLens } = useReadySession()
  const pwa = usePwa()
  const online = useOnline()
  const unread = useUnreadCount()
  const newReplies = useNewReplies()
  const hasEnquiries = useHasEnquiries()
  const location = useLocation()
  const [askingOut, setAskingOut] = useState(false)
  const saved = (location.state as { saved?: boolean } | null)?.saved === true
  const lensLabel = session.lens ? t(`lens_${session.lens}`) : t('web_role_none')
  const others = session.options.filter((o) => o.lens !== session.lens)
  const teaches = session.lens === 'teacher' || session.lens === 'class_teacher'
  const needsConnection = online ? null : t('more_needs_connection')
  const contact = session.me.phone ? formatPhone(session.me.phone) : (session.me.email ?? '')
  const name = session.me.self_name ?? t('more_name_missing')

  return (
    <>
      <TopBar title={t('profile_title')} />
      {saved ? (
        <div className="banner" role="status" style={{ marginBottom: 12 }}>
          {t('profile_saved')}
        </div>
      ) : null}

      {online ? (
        <Link className="card card-link more-me" to={accountPaths.profileEdit()}>
          <Avatar letter={initial(name)} primary />
          <span className="grow">
            <span className="title">{name}</span>
            <span className="meta">{t('more_role_line', lensLabel, contact)}</span>
            <span className="more-edit">{t('web_more_edit_profile')}</span>
          </span>
          <ChevronIcon />
        </Link>
      ) : (
        <div className="card more-me">
          <Avatar letter={initial(name)} primary />
          <span className="grow">
            <span className="title">{name}</span>
            <span className="meta">{t('more_role_line', lensLabel, contact)}</span>
          </span>
        </div>
      )}

      {others.length > 0 ? (
        <section className="card more-roles" aria-labelledby="more-roles-h">
          <h2 id="more-roles-h" className="label" style={{ margin: 0 }}>
            {t('web_more_using_as', lensLabel)}
          </h2>
          <ul className="list">
            {others.map((o) => (
              <li key={o.lens}>
                <button type="button" className="row" onClick={() => chooseLens(o.lens)}>
                  <SwapIcon />
                  <span className="grow">
                    <span className="title">
                      {t('lens_switch')} · {t(`lens_${o.lens}`)}
                    </span>
                    <br />
                    <span className="meta">{t(`lens_${o.lens}_count`, o.count)}</span>
                  </span>
                  <ChevronIcon />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Section title={t('web_more_activity')}>
        <ul className="card flush list">
          <Row
            to={accountPaths.inbox()}
            icon={<BellIcon />}
            title={t('inbox_title')}
            sub={t('web_account_inbox_sub')}
            badge={<Count n={unread} label={t('web_account_unread_count', unread ?? 0)} />}
          />
          {session.lens === 'guardian' ? (
            <Row
              to={accountPaths.myChildren()}
              icon={<UsersIcon />}
              title={t('more_my_children')}
              disabled={needsConnection}
            />
          ) : null}
          <Row
            to="/invitations"
            icon={<MailIcon />}
            title={t('more_invitations')}
            sub={
              session.lens === 'guardian'
                ? t('more_invitations_sub_guardian')
                : session.lens === 'student'
                  ? t('more_invitations_sub_student')
                  : t('web_more_invitations_sub')
            }
            disabled={needsConnection}
          />
          {/* Any lens: a teacher may ask another teacher about their own child. */}
          {hasEnquiries ? (
            <Row
              to={accountPaths.myEnquiries()}
              icon={<MailIcon />}
              title={t('hub_enquiry_mine_title')}
              sub={t('hub_enquiry_mine_sub')}
            />
          ) : null}
          {session.lens === 'guardian' ? (
            <Row
              to={reviewPaths.list()}
              icon={<StarIcon />}
              title={t('web_more_my_reviews')}
              sub={t('web_more_my_reviews_sub')}
              disabled={needsConnection}
            />
          ) : null}
        </ul>
      </Section>

      {teaches ? <WorkspaceSection online={online} /> : null}

      {teaches ? <NameConsent /> : null}

      {session.lens === 'teacher' ? (
        <>
          <Section title={t('more_section_getting_paid')}>
            <ul className="card flush list">
              <Row
                to={paths.paymentMethods()}
                icon={<WalletIcon />}
                title={t('more_where_students_pay')}
                sub={needsConnection ?? t('more_where_students_pay_sub')}
                disabled={needsConnection}
              />
            </ul>
          </Section>
          <Section title={t('web_hub_more_title')}>
            <ul className="card flush list">
              <Row
                to={paths.hub()}
                icon={<LayersIcon />}
                title={t('web_hub_more_title')}
                sub={needsConnection ?? t('web_hub_more_sub')}
                disabled={needsConnection}
              />
              <Row
                to={paths.hubBatches()}
                icon={<LayersIcon />}
                title={t('web_hub_batches_row')}
                sub={needsConnection ?? t('web_hub_batches_sub')}
                disabled={needsConnection}
              />
            </ul>
          </Section>
          <Section title={t('more_section_records')}>
            <ul className="card flush list">
              <Row
                to={paths.collections()}
                icon={<LayersIcon />}
                title={t('profile_collections')}
                sub={needsConnection ?? t('more_collections_sub')}
                disabled={needsConnection}
              />
              <Row
                to={paths.expenses()}
                icon={<WalletIcon />}
                title={t('expenses_title')}
                sub={needsConnection ?? t('summary_basis')}
                disabled={needsConnection}
              />
              <Row
                to={paths.moneySummary()}
                icon={<LayersIcon />}
                title={t('summary_title')}
                sub={needsConnection ?? t('summary_basis')}
                disabled={needsConnection}
              />
            </ul>
          </Section>
        </>
      ) : null}

      <Section title={t('web_more_account_app')}>
        <ul className="card flush list">
          <Row
            to="/settings"
            icon={<SettingsIcon />}
            title={t('more_settings')}
            sub={t('web_more_settings_sub')}
          />
          {/* A teacher's two-step entry stays one tap away; for everyone it is in Settings. */}
          {teaches ? <MfaEntry offline={needsConnection} /> : null}
          <Row
            to={helpPaths.list()}
            icon={<HelpIcon />}
            title={t('more_help')}
            sub={t('more_help_sub')}
            badge={<Count n={newReplies} label={t('web_help_new_replies', newReplies ?? 0)} />}
          />
          {pwa.canInstall ? (
            <li>
              <button type="button" className="row" onClick={() => void pwa.install()}>
                <DownloadIcon />
                <span className="grow">
                  <span className="title">{t('web_install')}</span>
                  <br />
                  <span className="meta">{t('web_install_sub')}</span>
                </span>
              </button>
            </li>
          ) : null}
        </ul>
      </Section>

      <ul
        className="card flush list"
        style={{ marginTop: 16 }}
        aria-label={t('more_section_account')}
      >
        <li>
          <button type="button" className="row" onClick={() => setAskingOut(true)}>
            <LogOutIcon />
            <span className="grow">
              <span className="title">{t('web_more_sign_out')}</span>
            </span>
          </button>
        </li>
        <Row
          to={accountPaths.deleteAccount()}
          icon={<WarningIcon />}
          title={t('more_delete_account')}
          sub={t('web_more_delete_sub')}
          disabled={needsConnection}
          danger
        />
      </ul>
      <p className="meta" style={{ textAlign: 'center', marginTop: 24 }}>
        {t('more_version', __APP_VERSION__)}
      </p>

      {askingOut ? (
        <Sheet title={t('web_more_sign_out_title')} onClose={() => setAskingOut(false)}>
          <p className="meta">
            {contact ? t('web_more_sign_out_body', contact) : t('web_more_sign_out_body_plain')}
          </p>
          <div className="button-row">
            <button type="button" className="btn btn-primary btn-money" onClick={signOut}>
              {t('web_more_sign_out')}
            </button>
            <button
              type="button"
              className="btn btn-text btn-money"
              data-autofocus
              onClick={() => setAskingOut(false)}
            >
              {t('action_cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </>
  )
}
