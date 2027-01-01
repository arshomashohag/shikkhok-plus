/**
 * The Students tab: every student of this teacher, once, with the
 * batches they sit in [0018]. As `StudentsScreen.kt`.
 *
 * The batch filter and the search go to the server, which answers with
 * the matching list; the client never filters a domain list itself.
 * What a row says a student owes is the server's `total_outstanding`,
 * printed as sent: the list decides no fee status of its own [TC-9].
 */
import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { listBatches } from '../../../api/endpoints'
import { useDebounced, useResource } from '../../../core/useResource'
import { useWide } from '../../../core/useWide'
import { useT } from '../../../i18n/i18n'
import { initial } from '../../../core/format'
import {
  Avatar,
  EmptyState,
  ErrorCard,
  Loading,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../../ui/components'
import { PlusIcon } from '../../../ui/icons'
import { useFlash } from '../classes/flash'
import { paths } from '../paths'
import { listStudents, type StudentFilter } from './api'
import {
  guardianCellLine,
  linkKey,
  mapStudent,
  studentContactLine,
  type LinkState,
  type Student,
} from './mappers'

/**
 * A contact — the phone, else the email, as the mappers chose — with its
 * invitation state under it, or "No contact" [W7 step 7].
 */
function PhoneCell({ contact, state }: { contact: string | null; state: LinkState }) {
  const { t } = useT()
  if (!contact) return <span className="meta">{t('web_students_no_phone')}</span>
  return (
    <>
      <div style={{ overflowWrap: 'anywhere' }}>{contact}</div>
      <div className="meta">{t(linkKey(state))}</div>
    </>
  )
}

/** "Physics A · Chemistry B", or "Not in a batch". */
function batchNames(s: Student, t: (k: string) => string): string {
  return s.seats.length === 0
    ? t('students_not_in_batch')
    : s.seats.map((seat) => seat.batchName).join(' · ')
}

/**
 * The wide-window form of the list: one row per student with the columns
 * a phone has no room for. Every value is the server's, shown as sent.
 */
function StudentsTable({ students }: { students: Student[] }) {
  const { t } = useT()
  const navigate = useNavigate()
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">{t('web_students_col_student')}</th>
            <th scope="col">{t('web_students_col_phone')}</th>
            <th scope="col">{t('web_students_col_guardian')}</th>
            <th scope="col">{t('web_students_col_batches')}</th>
            <th scope="col" className="num">
              {t('web_students_col_owed')}
            </th>
          </tr>
        </thead>
        <tbody>
          {students.map((s) => (
            <tr
              key={s.id}
              className="clickable"
              onClick={() => navigate(paths.studentDetail(s.id))}
            >
              <td>
                <div className="cell-person">
                  <Avatar letter={initial(s.name)} />
                  <Link to={paths.studentDetail(s.id)} onClick={(e) => e.stopPropagation()}>
                    {s.name}
                  </Link>
                </div>
              </td>
              <td>
                <PhoneCell contact={studentContactLine(s)} state={s.studentState} />
              </td>
              <td>
                <PhoneCell contact={guardianCellLine(s)} state={s.guardianState} />
              </td>
              <td>
                {s.seats.length === 0 ? (
                  <span className="meta">{t('students_not_in_batch')}</span>
                ) : (
                  <span className="chips" style={{ gap: 6 }}>
                    {s.seats.map((seat) => (
                      <span key={seat.enrollmentId} className="chip chip-neutral">
                        {seat.batchName}
                      </span>
                    ))}
                  </span>
                )}
              </td>
              <td className="num amount">{s.totalOutstanding.format()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * The phone form: name, batches and the sign-in state on the left, what
 * the server says the student owes on the right. The whole row opens the
 * student.
 */
function StudentsRows({ students }: { students: Student[] }) {
  const { t } = useT()
  return (
    <ul className="list card people-list" style={{ padding: 0 }}>
      {students.map((s) => (
        <li key={s.id}>
          <Link to={paths.studentDetail(s.id)} className="row">
            <Avatar letter={initial(s.name)} />
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>
                {s.name}
              </span>
              <span className="meta people-sub">
                <span>{batchNames(s, t)}</span>
                {s.studentState === 'pending' ? (
                  <span>{t('web_people_signin_pending')}</span>
                ) : null}
              </span>
            </span>
            <span className="end">
              <span className="amount">{s.totalOutstanding.format()}</span>
              <span className="meta">{t('web_people_owed_label')}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** The batch filter's select value: a batch id, or '' for every batch. */
function selectedBatch(filter: StudentFilter): string {
  return filter.kind === 'in-batch' ? filter.batchId : ''
}

export function StudentsList() {
  const { t, plural } = useT()
  const wide = useWide()
  const ids = useId()
  const [flash, dismissFlash] = useFlash()
  const [filter, setFilter] = useState<StudentFilter>({ kind: 'all' })
  const [query, setQuery] = useState('')
  // One request per pause in typing, not per keystroke; the list stays up
  // while the next answer comes, since its rows are valid either way.
  const searched = useDebounced(query)
  const filterKey = filter.kind === 'in-batch' ? filter.batchId : filter.kind
  const { resource, reload } = useResource(
    (signal) => listStudents(filter, searched, signal).then((rows) => rows.map(mapStudent)),
    [filterKey, searched],
    { keepPreviousOnKeyChange: true },
  )
  const batches = useResource((signal) => listBatches(signal), [])
  const batchList = batches.resource.state === 'loaded' ? batches.resource.data : []
  const narrowed = filter.kind !== 'all' || searched.trim() !== ''

  let body: React.ReactNode
  if (resource.state === 'loading') {
    body = <Loading rows={5} />
  } else if (resource.state === 'failed') {
    body = <ErrorCard title={t('students_error_title')} error={resource.error} onRetry={reload} />
  } else if (resource.data.length === 0) {
    body = narrowed ? (
      <EmptyState title={t('students_empty_filtered')} />
    ) : (
      <EmptyState
        title={t('students_empty_title')}
        body={t('web_people_empty_body')}
        action={
          <Link to={paths.studentNew()} className="btn btn-primary">
            {t('students_add')}
          </Link>
        }
      />
    )
  } else {
    body = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        {wide ? (
          <div className="card flush">
            <StudentsTable students={resource.data} />
          </div>
        ) : (
          <StudentsRows students={resource.data} />
        )}
        <p className="meta" style={{ marginTop: 12 }}>
          {t('web_people_private_note')}
        </p>
      </>
    )
  }

  const count = resource.state === 'loaded' ? resource.data.length : null
  return (
    <>
      <TopBar
        title={t('students_title')}
        subtitle={count !== null ? plural('batches_student_count', count) : undefined}
        actions={
          wide ? (
            <Link to={paths.studentNew()} className="btn btn-primary">
              <PlusIcon />
              {t('students_add')}
            </Link>
          ) : null
        }
      />
      <div className="people-toolbar">
        <label htmlFor={`${ids}-q`} className="visually-hidden">
          {t('students_search')}
        </label>
        <input
          id={`${ids}-q`}
          type="search"
          className="search"
          placeholder={t('students_search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="chips" role="group" aria-label={t('web_people_filters')}>
          {/* One chip for every batch, not one chip per batch: a native
              select, so arrows and type-ahead work and seven batches never
              wrap into rows above the list. */}
          <span className="chip chip-filter chip-select" data-on={filter.kind === 'in-batch'}>
            <label htmlFor={`${ids}-batch`} className="visually-hidden">
              {t('web_people_batch_filter')}
            </label>
            <select
              id={`${ids}-batch`}
              value={selectedBatch(filter)}
              onChange={(e) =>
                setFilter(
                  e.target.value ? { kind: 'in-batch', batchId: e.target.value } : { kind: 'all' },
                )
              }
            >
              <option value="">{t('web_people_all_batches')}</option>
              {batchList.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </span>
          <button
            type="button"
            className="chip chip-filter"
            aria-pressed={filter.kind === 'unassigned'}
            onClick={() =>
              setFilter(filter.kind === 'unassigned' ? { kind: 'all' } : { kind: 'unassigned' })
            }
          >
            {t('students_filter_unassigned')}
          </button>
        </div>
      </div>
      {body}
      {wide ? null : (
        <Link to={paths.studentNew()} className="btn btn-primary fab">
          <PlusIcon />
          {t('students_add')}
        </Link>
      )}
      {flash ? <Snackbar text={flash.text} onDismiss={dismissFlash} /> : null}
    </>
  )
}
