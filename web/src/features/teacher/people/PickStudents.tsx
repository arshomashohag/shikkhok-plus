/**
 * A roster's "add students": the teacher's students NOT already in this
 * batch, chosen with checkboxes, plus "New student" for anyone not on
 * the list yet [0018]. As `PickStudentsScreen.kt`.
 *
 * "New student" sits at the top, not after the list, so a teacher with
 * nobody to pick yet sees it first; it opens the add form with this batch
 * ticked, and that form returns to the roster. The count and "Add N
 * students" stay docked while the list scrolls, and the count includes
 * every ticked student, including any a search has hidden.
 */
import { useId, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { listBatches } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { useDebounced, useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { EmptyState, ErrorCard, Loading, TopBar } from '../../../ui/components'
import { PlusIcon } from '../../../ui/icons'
import { paths } from '../paths'
import { addStudentsToBatch, listStudents } from './api'
import { mapStudent } from './mappers'

export function PickStudents() {
  const { batchId = '' } = useParams()
  const { t, message } = useT()
  const navigate = useNavigate()
  const ids = useId()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // One request per pause in typing; the batch name is read once, not
  // again with every search.
  const searched = useDebounced(query)
  const { resource, reload } = useResource(
    (signal) =>
      listStudents({ kind: 'not-in-batch', batchId }, searched, signal).then((students) =>
        students.map(mapStudent),
      ),
    [batchId, searched],
    { keepPreviousOnKeyChange: true },
  )
  const batch = useResource(
    (signal) => listBatches(signal).then((all) => all.find((b) => b.id === batchId)?.name ?? ''),
    [batchId],
  )
  const back = paths.batch(batchId, 'students')

  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  async function add() {
    if (picked.length === 0) return
    setBusy(true)
    setError(null)
    try {
      await addStudentsToBatch(batchId, picked)
      navigate(back, { replace: true })
    } catch (e) {
      setError(message(e instanceof ApiError ? e.messageKey : 'error.unexpected'))
      setBusy(false)
    }
  }

  const batchName = batch.resource.state === 'loaded' ? batch.resource.data : ''
  const nobodyYet = resource.state === 'loaded' && resource.data.length === 0 && !searched.trim()
  const newStudent = (
    <Link to={paths.studentNew(batchId)} className="row people-new">
      <span className="avatar primary" aria-hidden="true">
        <PlusIcon />
      </span>
      <span className="grow">
        <span className="title" style={{ display: 'block' }}>
          {t('pick_students_new')}
        </span>
        <span className="meta">{t('web_people_pick_new_help')}</span>
      </span>
    </Link>
  )

  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={4} />
  else if (resource.state === 'failed')
    body = <ErrorCard title={t('students_error_title')} error={resource.error} onRetry={reload} />
  else if (resource.data.length === 0)
    body = searched.trim() ? (
      <EmptyState title={t('students_empty_filtered')} />
    ) : (
      <EmptyState
        title={t('web_people_pick_none_title')}
        body={t('web_people_pick_none_body')}
        action={
          <Link to={paths.studentNew(batchId)} className="btn btn-primary">
            {t('pick_students_new')}
          </Link>
        }
      />
    )
  else
    body = (
      <ul
        className="list card"
        style={{ padding: 0 }}
        aria-label={t('web_people_pick_group', batchName)}
      >
        {resource.data.map((s) => (
          <li key={s.id}>
            <label className="row" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={picked.includes(s.id)}
                onChange={() => toggle(s.id)}
              />
              <span className="grow">
                <span className="title" style={{ display: 'block' }}>
                  {s.name}
                </span>
                <span className="meta">
                  {s.seats.length === 0
                    ? t('students_not_in_batch')
                    : s.seats.map((seat) => seat.batchName).join(' · ')}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    )

  const cta =
    picked.length === 1 ? t('web_people_pick_add_one') : t('web_people_pick_add', picked.length)
  return (
    <>
      <TopBar
        title={t('web_people_pick_title')}
        subtitle={batchName ? t('web_people_pick_to', batchName) : undefined}
        back={back}
      />
      {nobodyYet ? null : (
        <>
          <div className="field" style={{ marginTop: 8 }}>
            <label htmlFor={`${ids}-q`} className="visually-hidden">
              {t('students_search')}
            </label>
            <input
              id={`${ids}-q`}
              type="search"
              placeholder={t('students_search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="card flush" style={{ marginBottom: 12 }}>
            {newStudent}
          </div>
          <div className="people-pick-head">
            <p className="label" aria-live="polite">
              {t('web_people_pick_selected', picked.length)}
            </p>
            {picked.length > 0 ? (
              <button
                type="button"
                className="btn btn-text btn-small"
                onClick={() => setPicked([])}
              >
                {t('web_people_pick_clear')}
              </button>
            ) : null}
          </div>
        </>
      )}
      {body}
      {error ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          {error}
        </div>
      ) : null}
      {nobodyYet ? null : (
        <div className="action-bar">
          <p className="meta" style={{ marginTop: 0 }}>
            {t('web_people_pick_fee_note')}
          </p>
          <button
            type="button"
            className="btn btn-primary btn-money"
            disabled={busy || picked.length === 0}
            onClick={() => void add()}
          >
            {picked.length === 0 ? t('web_people_pick_choose') : cta}
          </button>
        </div>
      )}
    </>
  )
}
