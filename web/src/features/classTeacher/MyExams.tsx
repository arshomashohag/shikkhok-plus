/**
 * The exams this person marks at a centre (CT-Exams-M), and one exam's
 * marks (CT-Marks-M). The marks are entered on the batch owner's own
 * {@link MarkSheet}: every box names its student, Enter saves and moves
 * on, each row has its own Absent and its own error with Retry, and since
 * the API saves one mark per write there is no per-row Save — the dock
 * says when every mark is in. Publishing asks first, saying who is told.
 *
 * Names and results only. Whether a mark may be entered, and whether the
 * sheet is complete enough to publish, are the server's answers: this
 * lens's exam response carries no counts, so Publish is left for the
 * server to refuse, and a refusal outlines the rows still missing one.
 */
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  listMyExams,
  publishMyExam,
  readMyExamResults,
  writeMyExamMark,
  type Schemas,
} from '../../api/endpoints'
import { formatLongDay } from '../../core/format'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { EmptyState, ErrorCard, Loading, Section, StaleBanner, TopBar } from '../../ui/components'
import { ChevronIcon } from '../../ui/icons'
import { mapExaminerResults } from '../teacher/exams/mappers'
import { MarkSheet } from '../teacher/exams/MarkSheet'
import { PUBLISH_INCOMPLETE_KEY, PublishStep } from '../teacher/exams/parts'
import './classTeacher.css'

type MyExam = Schemas['MyExamResponse']

/** The list's groups, by the server's own flags: to publish, published, cancelled. */
export function groupMyExams(exams: MyExam[]): { titleKey: string; exams: MyExam[] }[] {
  return [
    { titleKey: 'web_ct_exams_open', exams: exams.filter((e) => !e.cancelled && !e.published) },
    { titleKey: 'web_ct_exams_published', exams: exams.filter((e) => !e.cancelled && e.published) },
    { titleKey: 'exam_cancelled_chip', exams: exams.filter((e) => e.cancelled) },
  ].filter((g) => g.exams.length > 0)
}

export function MyExams() {
  const { t, lang } = useT()
  const { resource, reload } = useResource((signal) => listMyExams(signal), [])
  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={3} />
  else if (resource.state === 'failed')
    body = <ErrorCard title={t('my_exams_title')} error={resource.error} onRetry={reload} />
  else if (resource.data.length === 0)
    body = <EmptyState title={t('my_exams_title')} body={t('my_exams_empty')} />
  else
    body = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        {groupMyExams(resource.data).map((group) => (
          <Section key={group.titleKey} title={t(group.titleKey)}>
            <ul className="card flush list">
              {group.exams.map((exam) => (
                <li key={exam.exam_id}>
                  <Link className="row" to={`/my-exams/${exam.exam_id}`}>
                    <span className="grow">
                      <span className="title" style={{ display: 'block' }}>
                        {exam.title}
                      </span>
                      <span className="meta">
                        {[
                          exam.subject_name,
                          exam.batch_name,
                          formatLongDay(exam.date, lang),
                          t('batch_exam_out_of', exam.total_marks),
                        ].join(' · ')}
                      </span>
                      <span className="meta" style={{ display: 'block' }}>
                        {exam.centre_name}
                      </span>
                    </span>
                    <span className="end">
                      {exam.cancelled ? (
                        <span className="chip chip-neutral">{t('timetable_cancelled')}</span>
                      ) : exam.published ? (
                        <span className="chip chip-neutral">{t('my_exam_published')}</span>
                      ) : (
                        <span className="chip chip-due">{t('my_exam_draft')}</span>
                      )}
                    </span>
                    <ChevronIcon />
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ))}
        <p className="meta">{t('web_ct_exams_note')}</p>
      </>
    )
  return (
    <>
      <TopBar title={t('my_exams_title')} />
      {body}
    </>
  )
}

export function MyExamMarks() {
  const { examId = '' } = useParams()
  const { t, lang } = useT()
  const { resource, reload } = useResource(
    (signal) => readMyExamResults(examId, signal).then(mapExaminerResults),
    [examId],
  )
  const [outlineMissing, setOutlineMissing] = useState(false)

  if (resource.state !== 'loaded') {
    return (
      <>
        <TopBar title={t('my_exams_title')} back="/my-exams" />
        {resource.state === 'loading' ? (
          <Loading rows={4} />
        ) : (
          <ErrorCard title={t('my_exams_title')} error={resource.error} onRetry={reload} />
        )}
      </>
    )
  }

  const exam = resource.data
  const stale = resource.error !== null
  return (
    <>
      <TopBar
        title={`${exam.title} · ${t('batch_exam_out_of', exam.totalMarks)}`}
        subtitle={[exam.subjectName, exam.batchName, formatLongDay(exam.date, lang)].join(' · ')}
        back="/my-exams"
      />
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      {exam.cancelled ? (
        <p className="banner">{t('marks_exam_cancelled')}</p>
      ) : !exam.writable ? (
        <p className="banner">{t('mark_entry_read_only')}</p>
      ) : null}
      <MarkSheet
        rows={exam.rows}
        total={exam.totalMarks}
        writable={exam.writable}
        stale={stale}
        outlineMissing={outlineMissing}
        write={(body) => writeMyExamMark(examId, body)}
        onWritten={reload}
        footer={
          exam.writable && !stale ? (
            <PublishStep
              rows={exam.rows}
              published={exam.published}
              toEnter={null}
              publish={() => publishMyExam(examId)}
              onPublished={reload}
              onRefused={(key) => setOutlineMissing(key === PUBLISH_INCOMPLETE_KEY)}
            />
          ) : exam.published ? (
            <p className="banner">{t('mark_entry_published')}</p>
          ) : null
        }
      />
    </>
  )
}
