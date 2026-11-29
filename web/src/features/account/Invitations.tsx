/**
 * Places a teacher or a coaching centre has offered this number [v2].
 * Accepting grants a lens — an authorization change, so it is the
 * server's to make; this screen asks, then re-reads `/v1/me` to learn
 * what changed.
 *
 * - Waiting invitations come first; ones already declined sit under
 *   "Answered", where they can still be accepted.
 * - **Decline asks first**, naming what it does and what it does not. A
 *   guardian's "No, not my child" says the student's dues stay as they
 *   are: declining never removes the student or cancels a fee.
 * - The result stays on screen until dismissed, an error included; it is
 *   never a message that vanishes on its own.
 */
import { useState } from 'react'
import { Link } from 'react-router'
import {
  acceptInvitation,
  acceptMembership,
  declineInvitation,
  declineMembership,
  listInvitations,
  listMemberships,
  type Schemas,
} from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { formatPhone } from '../../core/format'
import { Money } from '../../core/money'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { useReadySession, useSession } from '../../session/session'
import { homeFor } from '../../shell/nav'
import { EmptyState, ErrorCard, Loading, Section, Sheet, TopBar } from '../../ui/components'
import { CheckCircleIcon, CrossIcon, WarningIcon } from '../../ui/icons'
import { securityPaths } from './security/paths'
import { CopyNumber } from '../student/CopyNumber'
import './more.css'

type Invitation = Schemas['InvitationResponse']
type Offer = Schemas['MembershipResponse']

/** What the person is about to decline, for the confirmation. */
type Declining = { kind: 'seat'; invitation: Invitation } | { kind: 'centre'; offer: Offer }

interface Outcome {
  ok: boolean
  text: string
  /** After joining, where it now is. */
  open?: boolean
}

function DeclineSheet({
  declining,
  busy,
  onConfirm,
  onCancel,
}: {
  declining: Declining
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useT()
  let title: string
  let lines: string[]
  let verb: string
  if (declining.kind === 'centre') {
    const centre = declining.offer.centre_name
    title = t('web_invite_decline_centre_title', centre)
    lines = [t('web_invite_decline_centre_line', centre), t('web_invite_decline_answered')]
    verb = t('web_invite_decline_verb')
  } else if (declining.invitation.role === 'guardian') {
    const child = declining.invitation.child_name ?? t('web_invite_the_student')
    title = t('web_invite_decline_child_title')
    lines = [
      t('web_invite_decline_child_see', child),
      t('web_invite_decline_child_dues', child),
      t('web_invite_decline_answered'),
    ]
    verb = t('web_invite_decline_child_verb')
  } else {
    const batch = declining.invitation.batch_name
    title = t('web_invite_decline_seat_title', batch)
    lines = [t('web_invite_decline_seat_see'), t('web_invite_decline_answered')]
    verb = t('web_invite_decline_verb')
  }
  return (
    <Sheet title={title} onClose={onCancel}>
      {declining.kind === 'seat' && declining.invitation.role === 'guardian' ? (
        <p className="meta" style={{ marginTop: 0 }}>
          {t(
            'web_invite_decline_child_body',
            declining.invitation.child_name ?? t('web_invite_the_student'),
            declining.invitation.batch_name,
          )}
        </p>
      ) : null}
      <ul className="meta" style={{ paddingLeft: 20 }}>
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <div className="button-row">
        <button
          type="button"
          className="btn btn-danger btn-money"
          disabled={busy}
          onClick={onConfirm}
        >
          {verb}
        </button>
        <button type="button" className="btn btn-text btn-money" data-autofocus onClick={onCancel}>
          {t('web_invite_keep')}
        </button>
      </div>
    </Sheet>
  )
}

export function Invitations() {
  const { t, message } = useT()
  const { refresh } = useSession()
  const { session } = useReadySession()
  const { resource, reload } = useResource((signal) => listInvitations(signal), [])
  const offers = useResource((signal) => listMemberships(signal), [])
  const [busy, setBusy] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [declining, setDeclining] = useState<Declining | null>(null)

  const failed = (e: unknown) =>
    e instanceof ApiError ? message(e.messageKey, e.details) : t('error_unexpected')

  async function answerSeat(inv: Invitation, accept: boolean) {
    setBusy(inv.enrollment_id)
    setOutcome(null)
    try {
      await (accept ? acceptInvitation(inv.enrollment_id) : declineInvitation(inv.enrollment_id))
      setOutcome({
        ok: true,
        text: accept
          ? t('invitation_accepted_confirmation', inv.batch_name)
          : t('invitation_declined_confirmation', inv.batch_name),
        open: accept,
      })
      reload()
      refresh()
    } catch (e) {
      setOutcome({ ok: false, text: failed(e) })
    } finally {
      setBusy(null)
      setDeclining(null)
    }
  }

  async function answerOffer(offer: Offer, accept: boolean) {
    setBusy(offer.member_id)
    setOutcome(null)
    try {
      await (accept ? acceptMembership(offer.member_id) : declineMembership(offer.member_id))
      setOutcome({
        ok: true,
        text: accept
          ? t('membership_accepted', offer.centre_name)
          : t('membership_declined', offer.centre_name),
      })
      offers.reload()
      refresh()
    } catch (e) {
      setOutcome({ ok: false, text: failed(e) })
    } finally {
      setBusy(null)
      setDeclining(null)
    }
  }

  const offerList = offers.resource.state === 'loaded' ? offers.resource.data : []
  const seats = resource.state === 'loaded' ? resource.data : []
  const pendingSeats = seats.filter((i) => i.decision !== 'declined')
  const answeredSeats = seats.filter((i) => i.decision === 'declined')
  const pendingOffers = offerList.filter((o) => o.decision !== 'declined')
  const answeredOffers = offerList.filter((o) => o.decision === 'declined')

  const seatCard = (inv: Invitation) => {
    const fee = Money.fromWireOrNull(inv.fee_amount)
    const forChild = inv.role === 'guardian' ? (inv.child_name ?? null) : null
    const declined = inv.decision === 'declined'
    return (
      <article key={inv.enrollment_id} className="card invite-card">
        <p className="label" style={{ margin: 0 }}>
          {forChild ? t('web_invite_kind_guardian') : t('web_invite_kind_seat')}
        </p>
        <h3 className="title invite-title">
          {forChild ? t('invitation_child_question', forChild) : inv.batch_name}
        </h3>
        <div className="meta">
          {[
            forChild ? inv.batch_name : null,
            (inv.subject as string[]).join(', ') || null,
            fee ? t('invitation_fee_per_month', fee.format()) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
        {declined ? (
          <span className="chip chip-neutral" style={{ marginTop: 8 }}>
            {t('invitation_state_declined')}
          </span>
        ) : null}
        <div className="button-row">
          {declined ? null : (
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy !== null}
              onClick={() => setDeclining({ kind: 'seat', invitation: inv })}
            >
              {forChild ? t('invitation_child_no') : t('invitation_decline')}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary grow"
            disabled={busy !== null}
            onClick={() => void answerSeat(inv, true)}
          >
            {declined
              ? t('web_invite_accept_now')
              : forChild
                ? t('invitation_child_yes')
                : t('invitation_accept')}
          </button>
        </div>
      </article>
    )
  }

  const offerCard = (offer: Offer) => {
    const declined = offer.decision === 'declined'
    return (
      <article key={offer.member_id} className="card invite-card">
        <p className="label" style={{ margin: 0 }}>
          {t('web_invite_kind_centre')}
        </p>
        <h3 className="title invite-title">{offer.centre_name}</h3>
        <div className="meta">
          {t('membership_offer_line', t(`centre_member_role_${offer.role}`))}
        </div>
        {declined ? (
          <span className="chip chip-neutral" style={{ marginTop: 8 }}>
            {t('invitation_state_declined')}
          </span>
        ) : null}
        <div className="button-row">
          {declined ? null : (
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy !== null}
              onClick={() => setDeclining({ kind: 'centre', offer })}
            >
              {t('invitation_decline')}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary grow"
            disabled={busy !== null}
            onClick={() => void answerOffer(offer, true)}
          >
            {declined ? t('web_invite_accept_now') : t('invitation_accept')}
          </button>
        </div>
      </article>
    )
  }

  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={2} />
  else if (resource.state === 'failed')
    body = (
      <ErrorCard title={t('invitations_error_title')} error={resource.error} onRetry={reload} />
    )
  else if (seats.length === 0 && offerList.length === 0) {
    const phone = session.me.phone
    body = (
      <EmptyState
        title={t('invitations_empty_title')}
        body={phone ? t('web_invite_empty_body', formatPhone(phone)) : t('invitations_empty_body')}
        action={
          phone ? (
            <CopyNumber shown={formatPhone(phone)} raw={phone} />
          ) : (
            <Link className="btn btn-outline" to={securityPaths.addContact('phone')}>
              {t('web_contact_add_phone')}
            </Link>
          )
        }
      />
    )
  } else {
    const waiting = pendingSeats.length + pendingOffers.length
    const answered = answeredSeats.length + answeredOffers.length
    body = (
      <>
        {waiting > 0 ? (
          <Section title={t('web_invite_waiting', waiting)}>
            <div className="grid-2">
              {pendingSeats.map(seatCard)}
              {pendingOffers.map(offerCard)}
            </div>
          </Section>
        ) : null}
        {answered > 0 ? (
          <Section title={t('web_invite_answered', answered)}>
            <div className="grid-2">
              {answeredSeats.map(seatCard)}
              {answeredOffers.map(offerCard)}
            </div>
          </Section>
        ) : null}
      </>
    )
  }

  const decliningBusy =
    declining !== null &&
    busy ===
      (declining.kind === 'centre' ? declining.offer.member_id : declining.invitation.enrollment_id)

  return (
    <>
      <TopBar title={t('invitations_title')} />
      <p className="meta" style={{ marginTop: 0 }}>
        {t('web_invite_lead')}
      </p>
      {outcome ? (
        <div
          className={outcome.ok ? 'banner ok' : 'banner error'}
          role={outcome.ok ? 'status' : 'alert'}
          style={{ marginBottom: 12 }}
        >
          {outcome.ok ? <CheckCircleIcon /> : <WarningIcon />}
          <div className="grow">
            {outcome.text}
            {outcome.open && session.lens ? (
              <>
                {' '}
                <Link to={homeFor(session.lens)}>{t('web_invite_open_home')}</Link>
              </>
            ) : null}
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('web_invite_dismiss')}
            onClick={() => setOutcome(null)}
          >
            <CrossIcon size={20} />
          </button>
        </div>
      ) : null}
      {body}
      {declining ? (
        <DeclineSheet
          declining={declining}
          busy={decliningBusy}
          onConfirm={() =>
            void (declining.kind === 'centre'
              ? answerOffer(declining.offer, false)
              : answerSeat(declining.invitation, false))
          }
          onCancel={() => setDeclining(null)}
        />
      ) : null}
    </>
  )
}
