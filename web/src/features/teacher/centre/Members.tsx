/**
 * A centre's managers and teachers: who is in, who was invited, who left.
 * **The one place anyone is invited to use the app for the centre**;
 * pay terms live in Staff & payroll.
 *
 * Every rule is the server's: an invitation grants nothing until accepted,
 * a removal takes effect on the member's next request, and the last
 * manager cannot be removed. This screen asks and shows the answer. A
 * member is managed from a sheet that names them; there is no Remove on
 * your own row, and removing asks first, in red, naming the person.
 *
 * An invitation goes by phone, email or both [FR6.4]; a member invited
 * by email alone has no phone, and the card shows the address instead
 * (`contactLine`) [C2]. A teacher invited with a phone number is sent
 * through the staff route, which records them and offers app access in
 * one step, so their record is waiting in Staff for their pay terms.
 */
import { useState } from 'react'
import { Link } from 'react-router'
import {
  inviteMember,
  inviteStaffTeacher,
  listMembers,
  revokeMember,
  type Schemas,
} from '../../../api/endpoints'
import { formatPhone, initial, normalisePhone } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useWide } from '../../../core/useWide'
import { useT } from '../../../i18n/i18n'
import { readIdentifier } from '../../auth/identifier'
import {
  Avatar,
  ErrorCard,
  Loading,
  Section,
  Sheet,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../../ui/components'
import { PlusIcon } from '../../../ui/icons'
import { Badge, ConfirmStep, failureText, FailureNote } from './centreUi'

type Member = Schemas['MemberResponse']
type Role = Member['role']

/** The state line under a member's name. */
export function memberState(m: Member): string {
  if (m.revoked) return 'centre_member_revoked'
  if (m.decision === 'pending') return 'centre_member_pending'
  if (m.decision === 'declined') return 'centre_member_declined'
  return 'centre_member_accepted'
}

const STATE_TONE: Record<string, string> = {
  centre_member_revoked: 'chip-neutral',
  centre_member_pending: 'chip-partial',
  centre_member_declined: 'chip-neutral',
  centre_member_accepted: 'chip-paid',
}

/**
 * The contact shown on a member's card: the formatted phone, else the
 * email the invitation went to, else nothing. `phone` is nullable since
 * invitations by email [C2]; `formatPhone` is never handed a null
 * [FR6.4] [NFR6.2].
 */
export function contactLine(m: Member): string | null {
  if (m.phone !== null) return formatPhone(m.phone)
  return m.invited_email ?? null
}

/**
 * The invitation body, or null while the form is not yet sendable
 * [FR6.4] [functional-spec W8 steps 2–3].
 *
 * Sendable when the name is non-blank, at least one of phone or email is
 * non-blank, and each non-blank value is well-formed. The at-least-one
 * rule is a presence check mirroring the schema's shape, not a policy:
 * whether the person may be invited is the server's. Blanks are omitted.
 */
export function inviteBody(
  name: string,
  phone: string,
  email: string,
  role: Role,
): Schemas['MemberInviteRequest'] | null {
  if (!name.trim() || (!phone.trim() && !email.trim())) return null
  const body: Schemas['MemberInviteRequest'] = { display_name: name.trim(), role }
  if (phone.trim()) {
    const normal = normalisePhone(phone)
    if (!normal) return null
    body.phone = normal
  }
  if (email.trim()) {
    const read = readIdentifier('email', email)
    if (!read || !('email' in read)) return null
    body.email = read.email
  }
  return body
}

/**
 * A teacher invited with a phone number becomes a staff record and an
 * invitation in one step, with no pay terms yet ("Not paid"), which the
 * manager sets in Staff. Null for a manager, or without a phone.
 */
export function staffTeacherBody(
  invite: Schemas['MemberInviteRequest'],
): Schemas['StaffTeacherRequest'] | null {
  if (invite.role !== 'teacher' || !invite.phone) return null
  return {
    display_name: invite.display_name,
    phone: invite.phone,
    email: invite.email ?? null,
    pay_basis: 'none',
    pay_rate: null,
  }
}

const ROLES: readonly Role[] = ['teacher', 'manager']

function InviteSheet({ onClose, onSent }: { onClose: () => void; onSent: (name: string) => void }) {
  const { t, message } = useT()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('teacher')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const body = inviteBody(name, phone, email, role)

  async function send() {
    if (!body) return
    setBusy(true)
    setFailure(null)
    try {
      const asStaff = staffTeacherBody(body)
      if (asStaff) await inviteStaffTeacher(asStaff)
      else await inviteMember(body)
      onSent(body.display_name)
    } catch (e) {
      setFailure(failureText(e, t, message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={t('centre_invite_title')}
      onClose={onClose}
      dirty={name.trim() !== '' || phone.trim() !== '' || email.trim() !== ''}
    >
      <div className="field" style={{ marginTop: 0 }}>
        <label htmlFor="cm-name">{t('centre_invite_name_label')}</label>
        <input
          id="cm-name"
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="cm-phone">{t('centre_invite_phone_label')}</label>
        <input
          id="cm-phone"
          type="tel"
          inputMode="tel"
          placeholder={t('auth_phone_hint')}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-describedby="cm-by-help"
        />
      </div>
      <div className="field">
        <label htmlFor="cm-email">{t('centre_invite_email_label')}</label>
        <input
          id="cm-email"
          type="email"
          inputMode="email"
          // Someone else's address: never offer the manager's own [NFR3.8].
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-describedby="cm-by-help"
        />
        <span id="cm-by-help" className="help">
          {t('centre_invite_by_help')}
        </span>
      </div>
      <fieldset className="field centre-fieldset">
        <legend>{t('centre_invite_role_label')}</legend>
        {ROLES.map((r) => (
          <label key={r} className="choice">
            <input
              type="radio"
              name="cm-role"
              value={r}
              checked={role === r}
              onChange={() => setRole(r)}
            />
            <span>
              <strong>{t(`centre_member_role_${r}`)}</strong>
              <span className="help centre-block">{t(`web_members_role_${r}_help`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="help">
        {role === 'teacher' && !phone.trim() && email.trim()
          ? t('web_members_invite_no_record')
          : t('web_members_invite_help')}
      </p>
      {failure ? <FailureNote text={failure} onRetry={() => void send()} /> : null}
      <div className="button-row">
        <button type="button" className="btn btn-outline" onClick={onClose}>
          {t('action_cancel')}
        </button>
        <button
          type="button"
          className="btn btn-primary grow"
          disabled={!body || busy}
          onClick={() => void send()}
        >
          {t('centre_invite_submit')}
        </button>
      </div>
    </Sheet>
  )
}

/** One member, and what can be done about them. */
function ManageSheet({
  member,
  onClose,
  onRemove,
}: {
  member: Member
  onClose: () => void
  onRemove: () => void
}) {
  const { t } = useT()
  return (
    <Sheet
      title={member.display_name}
      subtitle={[
        t(`centre_member_role_${member.role}`),
        contactLine(member),
        t(memberState(member)),
      ]
        .filter((part) => part !== null)
        .join(' · ')}
      onClose={onClose}
    >
      <p className="meta">{t('web_members_manage_body')}</p>
      <div className="button-row">
        <button type="button" className="btn btn-danger btn-money" onClick={onRemove}>
          {t('web_members_remove_open')}
        </button>
        <button type="button" className="btn btn-text btn-money" data-autofocus onClick={onClose}>
          {t('web_centre_close')}
        </button>
      </div>
    </Sheet>
  )
}

function RemoveSheet({
  member,
  onClose,
  onRemoved,
}: {
  member: Member
  onClose: () => void
  onRemoved: () => void
}) {
  const { t, message } = useT()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function confirm() {
    setBusy(true)
    setFailure(null)
    try {
      await revokeMember(member.member_id)
      onRemoved()
    } catch (e) {
      setFailure(failureText(e, t, message))
      setBusy(false)
    }
  }

  return (
    <ConfirmStep
      title={t('web_members_remove_title', member.display_name)}
      confirmLabel={t('web_members_remove_confirm')}
      cancelLabel={t('web_centre_keep')}
      tone="danger"
      busy={busy}
      failure={failure}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    >
      <p className="meta">{t('web_members_remove_body')}</p>
    </ConfirmStep>
  )
}

export function Members() {
  const { t } = useT()
  const wide = useWide()
  const { resource, reload } = useResource((signal) => listMembers(signal), [])
  const [inviting, setInviting] = useState(false)
  const [managing, setManaging] = useState<Member | null>(null)
  const [removing, setRemoving] = useState<Member | null>(null)
  const [snack, setSnack] = useState<string | null>(null)
  // Manage a member only from a read the server just confirmed.
  const fresh = resource.state === 'loaded' && !resource.refreshing && resource.error === null

  const row = (m: Member) => {
    const state = memberState(m)
    return (
      <li key={m.member_id}>
        <div className="row">
          <Avatar letter={initial(m.display_name)} primary={m.is_you} />
          <span className="grow">
            <span className="title">{m.display_name}</span>
            {m.is_you ? <Badge tone="chip-neutral">{t('centre_member_you')}</Badge> : null}
            <span className="meta centre-block">
              {[t(`centre_member_role_${m.role}`), contactLine(m)]
                .filter((part) => part !== null)
                .join(' · ')}
            </span>
            <span className="centre-block">
              <Badge tone={STATE_TONE[state] ?? 'chip-neutral'}>{t(state)}</Badge>
            </span>
          </span>
          {m.revoked || m.is_you ? null : (
            <button
              type="button"
              className="btn btn-outline btn-small"
              disabled={!fresh}
              aria-label={t('web_members_manage_named', m.display_name)}
              onClick={() => setManaging(m)}
            >
              {t('web_members_manage')}
            </button>
          )}
        </div>
      </li>
    )
  }

  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={3} />
  else if (resource.state === 'failed')
    body = <ErrorCard title={t('centre_members_title')} error={resource.error} onRetry={reload} />
  else {
    const live = resource.data.filter((m) => !m.revoked)
    const managers = live.filter((m) => m.role === 'manager')
    const teachers = live.filter((m) => m.role === 'teacher')
    const removed = resource.data.filter((m) => m.revoked)
    body = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        {live.filter((m) => !m.is_you).length === 0 ? (
          <p className="meta">{t('centre_members_empty')}</p>
        ) : null}
        {managers.length > 0 ? (
          <Section title={t('web_members_managers', managers.length)}>
            <ul className="card flush list centre-people">{managers.map(row)}</ul>
          </Section>
        ) : null}
        {teachers.length > 0 ? (
          <Section title={t('web_members_teachers', teachers.length)}>
            <ul className="card flush list centre-people">{teachers.map(row)}</ul>
          </Section>
        ) : null}
        {removed.length > 0 ? (
          <Section title={t('web_members_removed', removed.length)}>
            <ul className="card flush list centre-people">{removed.map(row)}</ul>
          </Section>
        ) : null}
      </>
    )
  }

  return (
    <>
      <TopBar
        title={t('web_nav_members')}
        back={wide ? undefined : '/more'}
        actions={
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => setInviting(true)}
          >
            <PlusIcon size={18} />
            {t('web_members_invite')}
          </button>
        }
      />
      <p className="meta">
        {t('web_members_intro')} <Link to="/centre-staff">{t('web_nav_staff_payroll')}</Link>
      </p>
      {body}
      {inviting ? (
        <InviteSheet
          onClose={() => setInviting(false)}
          onSent={(name) => {
            setInviting(false)
            setSnack(t('centre_invite_sent', name))
            reload()
          }}
        />
      ) : null}
      {managing ? (
        <ManageSheet
          member={managing}
          onClose={() => setManaging(null)}
          onRemove={() => {
            setRemoving(managing)
            setManaging(null)
          }}
        />
      ) : null}
      {removing ? (
        <RemoveSheet
          member={removing}
          onClose={() => setRemoving(null)}
          onRemoved={() => {
            setSnack(t('centre_member_removed', removing.display_name))
            setRemoving(null)
            reload()
          }}
        />
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={() => setSnack(null)} /> : null}
    </>
  )
}
