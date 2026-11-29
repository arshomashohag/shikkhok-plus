/**
 * The owner's join requests [H5]: the inbox, and one request with its
 * answers. Reached from the listing editor's "Join requests" row, which is
 * drawn only once the inbox read succeeds, and from a `hub_enquiry_received`
 * inbox message, under the current teacher workspace.
 *
 * **The server decides; the screens render.** The list is in the server's
 * order, open requests first. The guardian's contact is a `tel:` or
 * `mailto:` link only when the server sent one, which it does only while
 * the guardian chose to share it; otherwise it reads "Not shared". The
 * answers offered are exactly `outcomes_allowed`, and "Add as student"
 * opens the add-student form filled from the request, which answers
 * `added` once the student is saved (`people/NewStudent.tsx`). Every
 * refused answer reads in the server's words.
 *
 * Opened while join requests are switched off, or for a request that is
 * gone, either screen says so plainly, with no Retry.
 *
 * **Interested families** [0049] are listed below the requests: each open
 * interest's class, the family's number as a `tel:` link (the server reads
 * it from their account now, and sends none once they remove it), and
 * Done, which closes it quietly: the family is told nothing.
 */
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError } from '../../../api/errors'
import { formatDateTime, formatPhone, formatShortDate } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import {
  EmptyState,
  ErrorCard,
  Loading,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../../ui/components'
import { ChevronIcon } from '../../../ui/icons'
import { paths } from '../paths'
import { ConfirmStep } from '../centre/centreUi'
import {
  ACTIONS,
  GUARDIAN_OUTCOME_KEY,
  OWNER_OUTCOME_KEY,
  closeEnquiry,
  closeInterest,
  tellSeatOpen,
  levelKey,
  listOwnerEnquiries,
  listOwnerInterests,
  readOwnerEnquiry,
  type OwnerEnquiry,
  type OwnerInterest,
  type Outcome,
} from './enquiries.api'
import { failureText, FailureBanner } from './hubUi'

/**
 * A read that failed for a reason trying again cannot fix — switched off,
 * not found — reads as the server's sentence; anything else is an error
 * card with Retry when the server says it can help.
 */
function Failed({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  const { t, message } = useT()
  if (!error.offline && !error.retryable)
    return (
      <div className="banner info" role="status">
        <p className="grow" style={{ margin: 0 }}>
          {message(error.messageKey)}
        </p>
      </div>
    )
  return <ErrorCard title={t('hub_enquiry_inbox_title')} error={error} onRetry={onRetry} />
}

/** Open, or the answer given, in the owner's words. */
function StatusChip({ enquiry }: { enquiry: OwnerEnquiry }) {
  const { t } = useT()
  if (enquiry.status === 'open')
    return <span className="chip chip-partial">{t('hub_enquiry_needs_answer')}</span>
  return enquiry.outcome ? (
    <span className="chip">{t(OWNER_OUTCOME_KEY[enquiry.outcome])}</span>
  ) : null
}

type InboxFilter = 'all' | 'open' | Outcome
const INBOX_FILTERS: readonly InboxFilter[] = ['all', 'open', 'call_us', 'added', 'not_now']

/** Whether a request falls under a filter, by the status and outcome the server sent. */
const inFilter = (e: OwnerEnquiry, f: InboxFilter) =>
  f === 'all' ? true : f === 'open' ? e.status === 'open' : e.status === 'closed' && e.outcome === f

export function OwnerEnquiries() {
  const { t, lang } = useT()
  const { resource, reload } = useResource((signal) => listOwnerEnquiries(signal), [])
  const [filter, setFilter] = useState<InboxFilter>('all')

  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={3} />
  else if (resource.state === 'failed') body = <Failed error={resource.error} onRetry={reload} />
  else if (resource.data.length === 0) body = <EmptyState title={t('hub_enquiry_inbox_empty')} />
  else
    body = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        <div className="chips" role="group" aria-label={t('web_hub_inbox_filter')}>
          {INBOX_FILTERS.map((f) => {
            const n = resource.data.filter((e) => inFilter(e, f)).length
            if (f !== 'all' && n === 0) return null
            return (
              <button
                key={f}
                type="button"
                className="chip chip-filter"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {t(`web_hub_inbox_filter_${f}`, n)}
              </button>
            )
          })}
        </div>
        <ul className="card flush list" aria-label={t('hub_enquiry_inbox_title')}>
          {resource.data
            .filter((e) => inFilter(e, filter))
            .map((e) => (
              <li key={e.id}>
                <Link className="row" to={paths.hubEnquiry(e.id)}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="title" style={{ overflowWrap: 'anywhere' }}>
                      {e.student_name}
                    </div>
                    <div className="meta" style={{ overflowWrap: 'anywhere' }}>
                      {t(levelKey(e.class_level))} · {e.batch_title ?? t('hub_enquiry_any_class')} ·{' '}
                      {formatDateTime(e.received_at, lang, true)}
                    </div>
                  </div>
                  <div className="end">
                    <StatusChip enquiry={e} />
                  </div>
                  <ChevronIcon />
                </Link>
              </li>
            ))}
        </ul>
        <p className="meta">{t('web_hub_inbox_typed_note')}</p>
      </>
    )

  return (
    <>
      <TopBar
        title={t('hub_enquiry_inbox_title')}
        subtitle={t('web_hub_inbox_sub')}
        back={paths.hub()}
      />
      {body}
      <OwnerInterests />
    </>
  )
}

/** The owner's open interests [0049], each with its number and Done. */
export function OwnerInterests() {
  const { t, message, lang } = useT()
  const { resource, reload } = useResource((signal) => listOwnerInterests(signal), [])
  const [busy, setBusy] = useState<string | null>(null)
  const [failure, setFailure] = useState<{ id: string; text: string } | null>(null)
  const [snack, setSnack] = useState<string | null>(null)
  const [asking, setAsking] = useState<{ id: string; kind: 'done' | 'seat' } | null>(null)

  async function done(id: string) {
    setBusy(id)
    setFailure(null)
    try {
      await closeInterest(id)
      setSnack(t('web_hub_interest_done_snack'))
      reload()
    } catch (e) {
      setFailure({ id, text: `${t('web_hub_interest_failed')} ${failureText(e, t, message)}` })
    } finally {
      setAsking(null)
      setBusy(null)
    }
  }

  async function seatOpen(id: string) {
    setBusy(id)
    setFailure(null)
    try {
      await tellSeatOpen(id)
      setSnack(t('web_hub_seat_open_snack'))
      reload()
    } catch (e) {
      setFailure({ id, text: `${t('web_hub_interest_failed')} ${failureText(e, t, message)}` })
    } finally {
      setAsking(null)
      setBusy(null)
    }
  }

  // Switched off, or another failure: the requests above already say so.
  if (resource.state !== 'loaded') return null

  return (
    <section className="section">
      <div className="section-head">
        <h2>{t('web_hub_interest_owner_title')}</h2>
      </div>
      <p className="meta">{t('web_hub_interest_owner_help')}</p>
      {resource.data.length === 0 ? (
        <EmptyState title={t('web_hub_interest_owner_empty')} />
      ) : (
        <ul className="card flush list" aria-label={t('web_hub_interest_owner_title')}>
          {resource.data.map((i: OwnerInterest) => (
            <li key={i.id}>
              <div className="row">
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="title">
                    {i.guardian_phone ? (
                      <a href={`tel:${i.guardian_phone}`}>{formatPhone(i.guardian_phone)}</a>
                    ) : (
                      t('web_hub_interest_number_removed')
                    )}
                  </div>
                  <div className="meta" style={{ overflowWrap: 'anywhere' }}>
                    {i.batch_title ?? t('web_hub_interest_class_gone')} ·{' '}
                    {t('web_hub_interest_shared_on', formatShortDate(i.shared_on, lang))}
                  </div>
                  {i.seat_notice_on ? (
                    <div className="meta">
                      {t('web_hub_seat_open_sent_on', formatShortDate(i.seat_notice_on, lang))}
                    </div>
                  ) : null}
                </div>
                <div
                  className="button-row"
                  style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}
                >
                  {i.seat_notice_on ? null : (
                    <button
                      type="button"
                      className="btn btn-primary btn-small"
                      disabled={busy !== null}
                      onClick={() => setAsking({ id: i.id, kind: 'seat' })}
                    >
                      {t('web_hub_seat_open')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline btn-small"
                    disabled={busy !== null}
                    onClick={() => setAsking({ id: i.id, kind: 'done' })}
                  >
                    {t('web_hub_interest_done')}
                  </button>
                </div>
              </div>
              {failure?.id === i.id ? <FailureBanner text={failure.text} /> : null}
            </li>
          ))}
        </ul>
      )}
      {asking?.kind === 'done' ? (
        <ConfirmStep
          title={t('web_hub_interest_done_title')}
          confirmLabel={t('web_hub_interest_done_confirm')}
          tone="danger"
          busy={busy !== null}
          onConfirm={() => void done(asking.id)}
          onCancel={() => setAsking(null)}
        >
          <p className="meta">{t('web_hub_interest_done_body')}</p>
        </ConfirmStep>
      ) : null}
      {asking?.kind === 'seat' ? (
        <ConfirmStep
          title={t('web_hub_seat_open_title')}
          confirmLabel={t('web_hub_seat_open_confirm')}
          busy={busy !== null}
          onConfirm={() => void seatOpen(asking.id)}
          onCancel={() => setAsking(null)}
        >
          <p className="meta">{t('web_hub_seat_open_body')}</p>
          <blockquote className="hub-quote">{t('web_hub_seat_open_inbox_body')}</blockquote>
          <p className="meta">{t('web_hub_seat_open_once')}</p>
        </ConfirmStep>
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={() => setSnack(null)} /> : null}
    </section>
  )
}

export function EnquiryDetail() {
  const { t } = useT()
  const { enquiryId = '' } = useParams()
  const { resource, reload } = useResource(
    (signal) => readOwnerEnquiry(enquiryId, signal),
    [enquiryId],
  )

  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={4} />
  else if (resource.state === 'failed') body = <Failed error={resource.error} onRetry={reload} />
  else body = <Detail key={resource.loadedAt.getTime()} initial={resource.data} />

  return (
    <>
      <TopBar title={t('hub_enquiry_detail_title')} back={paths.hubEnquiries()} />
      {body}
    </>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="meta">{label}</div>
      <div style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{children}</div>
    </div>
  )
}

function Detail({ initial }: { initial: OwnerEnquiry }) {
  const { t, message, lang } = useT()
  const navigate = useNavigate()
  const [enquiry, setEnquiry] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ text: string; retry: Outcome | null } | null>(null)
  const [snack, setSnack] = useState<string | null>(null)

  const [asking, setAsking] = useState<Outcome | null>(null)

  async function answer(outcome: Outcome) {
    setBusy(true)
    setFailure(null)
    try {
      setEnquiry(await closeEnquiry(enquiry.id, outcome))
      setSnack(t('web_hub_enquiry_answered_snack', t(GUARDIAN_OUTCOME_KEY[outcome])))
    } catch (e) {
      const retryable = !(e instanceof ApiError) || e.offline || e.retryable
      setFailure({
        text: `${t('hub_enquiry_close_failed')} ${failureText(e, t, message)}`,
        retry: retryable ? outcome : null,
      })
    } finally {
      setAsking(null)
      setBusy(false)
    }
  }

  function act(outcome: Outcome) {
    // Adding is the add-student form's to finish: it saves, then answers.
    if (outcome === 'added') navigate(paths.studentNew(enquiry.batch_id ?? undefined, enquiry.id))
    // Every other answer reaches the family: it asks first, quoting what they will see.
    else setAsking(outcome)
  }

  const offered = ACTIONS.filter((a) => enquiry.outcomes_allowed.includes(a.outcome))
  const phone = enquiry.guardian_phone
  const email = enquiry.guardian_email

  return (
    <>
      <div className="card">
        <p style={{ marginTop: 0 }}>
          <StatusChip enquiry={enquiry} />
        </p>
        <Field label={t('hub_enquiry_student_name')}>{enquiry.student_name}</Field>
        <Field label={t('hub_enquiry_class_level')}>{t(levelKey(enquiry.class_level))}</Field>
        {enquiry.message ? (
          <Field label={t('hub_enquiry_field_message')}>{enquiry.message}</Field>
        ) : null}
        <Field label={t('hub_enquiry_field_batch')}>
          {enquiry.batch_title ?? t('hub_enquiry_any_class')}
        </Field>
        <Field label={t('hub_enquiry_field_received')}>
          {formatDateTime(enquiry.received_at, lang, true)}
        </Field>
        <Field label={t('hub_enquiry_field_contact')}>
          {phone ? (
            <a href={`tel:${phone}`}>{formatPhone(phone)}</a>
          ) : email ? (
            <a href={`mailto:${email}`}>{email}</a>
          ) : (
            t('hub_enquiry_contact_not_shared')
          )}
        </Field>
      </div>

      {failure ? (
        <FailureBanner
          text={failure.text}
          onRetry={failure.retry ? () => void answer(failure.retry as Outcome) : undefined}
        />
      ) : null}

      {offered.length > 0 ? (
        <section className="section" aria-labelledby="hub-answer">
          <div className="section-head">
            <h2 id="hub-answer">{t('web_hub_enquiry_answer_title')}</h2>
          </div>
          <p className="meta">{t('web_hub_enquiry_answer_help')}</p>
          <ul className="hub-answers">
            {offered.map((a) => (
              <li key={a.outcome}>
                <button
                  type="button"
                  className={a.outcome === 'added' ? 'btn btn-primary' : 'btn btn-outline'}
                  disabled={busy}
                  aria-describedby={`hub-answer-${a.outcome}`}
                  onClick={() => act(a.outcome)}
                >
                  {t(a.key)}
                </button>
                <span id={`hub-answer-${a.outcome}`} className="help">
                  {a.outcome === 'added'
                    ? t('web_hub_enquiry_add_help')
                    : t('web_hub_enquiry_they_see', t(GUARDIAN_OUTCOME_KEY[a.outcome]))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {asking ? (
        <ConfirmStep
          title={t(
            asking === 'not_now'
              ? 'web_hub_enquiry_confirm_not_now_title'
              : 'web_hub_enquiry_confirm_call_title',
          )}
          confirmLabel={t(
            asking === 'not_now' ? 'web_hub_enquiry_send_not_now' : 'hub_enquiry_action_call_us',
          )}
          tone={asking === 'not_now' ? 'danger' : 'primary'}
          busy={busy}
          onConfirm={() => void answer(asking)}
          onCancel={() => setAsking(null)}
        >
          <p className="meta">{t('web_hub_enquiry_family_sees', enquiry.student_name)}</p>
          <blockquote className="hub-quote">{t(GUARDIAN_OUTCOME_KEY[asking])}</blockquote>
          <p className="meta">{t('web_hub_enquiry_closes')}</p>
        </ConfirmStep>
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={() => setSnack(null)} /> : null}
    </>
  )
}
