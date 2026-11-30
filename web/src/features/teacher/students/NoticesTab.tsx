/**
 * T7 · Notices tab. The composer first, so writing a new notice never
 * means scrolling past every old one; then the batch's notices in the
 * server's order, each with Edit and Remove.
 *
 * **A notice reaches every family that has joined the batch**, so Send
 * asks first, showing the text as it will go out. A send that fails says
 * so beside the composer and keeps the text; nothing is queued [D-9].
 * Editing changes the text families see and sends no new notification;
 * the edit sheet asks before throwing away a changed text.
 *
 * The API returns notices the teacher wrote. It does not mark the
 * schedule-change notices the design draws, nor how many families have
 * seen one, so neither is drawn here.
 */
import { useCallback, useState } from 'react'
import { ApiError } from '../../../api/errors'
import { ago } from '../../../core/format'
import { useOnline, useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { EmptyState, ErrorCard, Loading, Section, Sheet, Snackbar } from '../../../ui/components'
import type { BatchTabProps } from '../area'
import { editAnnouncement, listAnnouncements, postAnnouncement, removeAnnouncement } from './api'
import { mapNotices, type Notice } from './mappers'

/** The server's limit on a notice body. */
const NOTICE_MAX = 4000

type Dialog =
  { kind: 'send' } | { kind: 'edit'; notice: Notice } | { kind: 'remove'; notice: Notice } | null

export function NoticesTab({ batchId, batch }: BatchTabProps) {
  const { t, message } = useT()
  const online = useOnline()
  const { resource, reload } = useResource(
    (signal) => listAnnouncements(batchId, signal).then(mapNotices),
    [batchId],
  )
  const [draft, setDraft] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busy, setBusy] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [snack, setSnack] = useState<string | null>(null)
  const dismiss = useCallback(() => setSnack(null), [])

  const errorText = (e: unknown) =>
    e instanceof ApiError && e.offline
      ? t('web_notices_offline')
      : message(e instanceof ApiError ? e.messageKey : 'error.unexpected')

  async function write(action: () => Promise<unknown>, done: string): Promise<boolean> {
    setBusy(true)
    try {
      await action()
      setSnack(done)
      reload()
      return true
    } catch (e) {
      setSnack(errorText(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function post() {
    const body = draft.trim()
    if (!body) return
    setBusy(true)
    setSendError(null)
    try {
      await postAnnouncement(batchId, body)
      setDialog(null)
      setDraft('')
      setSnack(t('web_notices_sent'))
      reload()
    } catch (e) {
      // The text stays in the composer; the reason sits beside it.
      setDialog(null)
      setSendError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  let list: React.ReactNode
  if (resource.state === 'loading') list = <Loading rows={3} />
  else if (resource.state === 'failed')
    list = <ErrorCard title={t('batch_tab_notices')} error={resource.error} onRetry={reload} />
  else if (resource.data.length === 0)
    list = <EmptyState title={t('batch_notices_empty')} body={t('batch_notices_empty_body')} />
  else {
    const actionable = resource.error === null && !resource.refreshing && online
    list = (
      <Section title={t('web_notices_sent_count', resource.data.length)}>
        <div className="notices">
          {resource.data.map((n) => (
            <article key={n.id} className="card">
              <p className="notice-body">{n.body}</p>
              <div className="meta">
                {ago(n.postedAt, new Date(), t)}
                {n.edited ? ` · ${t('batch_notice_edited')}` : ''}
              </div>
              {actionable ? (
                <div className="seat-actions" style={{ padding: '8px 0 0', marginLeft: -12 }}>
                  <button
                    type="button"
                    className="btn btn-text btn-small"
                    onClick={() => setDialog({ kind: 'edit', notice: n })}
                  >
                    {t('batch_notice_edit')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-text btn-small danger"
                    onClick={() => setDialog({ kind: 'remove', notice: n })}
                  >
                    {t('batch_remove')}
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </Section>
    )
  }

  const canPost = online && !busy && draft.trim() !== ''
  return (
    <>
      <form
        className="card notice-composer"
        onSubmit={(e) => {
          e.preventDefault()
          if (canPost) setDialog({ kind: 'send' })
        }}
      >
        <div className="field" style={{ marginTop: 0 }}>
          <label htmlFor="notice-draft">{t('web_notices_new_label')}</label>
          <textarea
            id="notice-draft"
            placeholder={t('batch_write_notice')}
            value={draft}
            maxLength={NOTICE_MAX}
            onChange={(e) => {
              setDraft(e.target.value)
              setSendError(null)
            }}
            aria-invalid={sendError ? true : undefined}
            aria-describedby={['notice-help', sendError ? 'notice-error' : null]
              .filter(Boolean)
              .join(' ')}
          />
          <span id="notice-help" className="help">
            {online ? t('batch_notice_help') : t('more_needs_connection')} ·{' '}
            {t('class_text_counter', draft.length, NOTICE_MAX)}
          </span>
        </div>
        {sendError ? (
          <div className="banner error" role="alert" id="notice-error" style={{ marginTop: 12 }}>
            <span>
              <strong>{t('web_notices_not_sent')}</strong> {sendError}
            </span>
          </div>
        ) : null}
        <div className="button-row" style={{ justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={!canPost}>
            {t('batch_notice_send')}
          </button>
        </div>
      </form>
      {list}

      {dialog?.kind === 'send' ? (
        <Sheet title={t('web_notices_send_title')} onClose={() => setDialog(null)}>
          <div className="card notice-preview">
            <p className="notice-body">{draft.trim()}</p>
          </div>
          <p className="meta">
            {batch ? t('web_notices_send_body', batch.name) : t('web_notices_send_body_plain')}
          </p>
          <div className="button-row">
            <button
              type="button"
              className="btn btn-primary btn-money"
              disabled={busy}
              onClick={() => void post()}
            >
              {t('web_notices_send_confirm')}
            </button>
            <button
              type="button"
              className="btn btn-text btn-money"
              data-autofocus
              onClick={() => setDialog(null)}
            >
              {t('web_leave_keep')}
            </button>
          </div>
        </Sheet>
      ) : null}
      {dialog?.kind === 'edit' ? (
        <EditSheet
          notice={dialog.notice}
          busy={busy}
          onClose={() => setDialog(null)}
          onSave={(body) =>
            void write(
              () => editAnnouncement(dialog.notice.id, body),
              t('web_notices_updated'),
            ).then((ok) => ok && setDialog(null))
          }
        />
      ) : null}
      {dialog?.kind === 'remove' ? (
        <Sheet title={t('batch_notice_remove_title')} onClose={() => setDialog(null)}>
          <p className="meta">{t('batch_notice_remove_body')}</p>
          <div className="button-row">
            <button
              type="button"
              className="btn btn-destructive btn-money"
              disabled={busy}
              onClick={() =>
                void write(
                  () => removeAnnouncement(dialog.notice.id),
                  t('web_notices_removed'),
                ).then(() => setDialog(null))
              }
            >
              {t('web_notices_remove_confirm')}
            </button>
            <button
              type="button"
              className="btn btn-text btn-money"
              data-autofocus
              onClick={() => setDialog(null)}
            >
              {t('web_notices_keep')}
            </button>
          </div>
        </Sheet>
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={dismiss} /> : null}
    </>
  )
}

function EditSheet({
  notice,
  busy,
  onClose,
  onSave,
}: {
  notice: Notice
  busy: boolean
  onClose: () => void
  onSave: (body: string) => void
}) {
  const { t } = useT()
  const [text, setText] = useState(notice.body)
  return (
    <Sheet title={t('web_notices_edit_title')} onClose={onClose} dirty={text !== notice.body}>
      <div className="field">
        <label htmlFor="notice-edit">{t('batch_notice_label')}</label>
        <textarea
          id="notice-edit"
          value={text}
          maxLength={NOTICE_MAX}
          aria-describedby="notice-edit-help"
          onChange={(e) => setText(e.target.value)}
        />
        <span className="help" id="notice-edit-help">
          {t('web_notices_edit_help')}
        </span>
      </div>
      <div className="button-row">
        <button
          type="button"
          className="btn btn-primary btn-money"
          disabled={busy || text.trim() === '' || text.trim() === notice.body}
          onClick={() => onSave(text.trim())}
        >
          {t('web_notices_save')}
        </button>
        <button type="button" className="btn btn-text btn-money" onClick={onClose}>
          {t('web_notices_keep_as_is')}
        </button>
      </div>
    </Sheet>
  )
}
