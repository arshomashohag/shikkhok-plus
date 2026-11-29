/**
 * T7 · Single batch: the header (name, days, time, fee) and five tabs —
 * Students · Classes · Fees · Exams · Notices. Each tab belongs to an area
 * (students/, classes/, exams/) and loads its own data, so one tab failing
 * never blanks another.
 *
 * The open tab is in the URL (`?tab=fees`), so a screen that finishes —
 * creating an exam, recording a class — can return to the tab it came
 * from. The tabs are a real tablist: one tab stop, arrow keys move between
 * tabs, and the panel is labelled by its tab.
 */
import { useRef, type KeyboardEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { listBatches } from '../../api/endpoints'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { ErrorCard, Loading, Snackbar, TopBar } from '../../ui/components'
import { EditIcon } from '../../ui/icons'
import { useScheduleLine } from './Batches'
import { ClassesTab } from './classes'
import { useFlash } from './classes/flash'
import { ExamsTab } from './exams'
import { mapBatch } from './mappers'
import { paths, type BatchTab } from './paths'
import { FeesTab, NoticesTab, StudentsTab } from './students'
import './teacher.css'

const TABS: readonly BatchTab[] = ['students', 'classes', 'fees', 'exams', 'notices']

const TAB_LABEL: Record<BatchTab, string> = {
  students: 'batch_tab_students',
  classes: 'batch_tab_classes',
  fees: 'web_batch_tab_fees',
  exams: 'batch_tab_exams',
  notices: 'batch_tab_notices',
}

export function BatchDetail() {
  const { batchId = '' } = useParams()
  const { t } = useT()
  const scheduleLine = useScheduleLine()
  const [search, setSearch] = useSearchParams()
  const [flash, dismissFlash] = useFlash()
  const tabRefs = useRef<Partial<Record<BatchTab, HTMLButtonElement | null>>>({})
  const requested = search.get('tab') as BatchTab | null
  const tab: BatchTab = requested && TABS.includes(requested) ? requested : 'students'
  const { resource, reload } = useResource(
    (signal) =>
      listBatches(signal).then((all) => all.map(mapBatch).find((b) => b.id === batchId) ?? null),
    [batchId],
  )

  if (resource.state === 'loading') {
    return (
      <>
        <TopBar title={t('roster_title_fallback')} back="/batches" />
        <Loading rows={5} />
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        <TopBar title={t('roster_title_fallback')} back="/batches" />
        <ErrorCard title={t('batch_not_found')} error={resource.error} onRetry={reload} />
      </>
    )
  }

  const batch = resource.data
  const fee = batch?.defaultFee
    ? batch.feeDueDay
      ? t('batch_fee_due', batch.defaultFee.format(), batch.feeDueDay)
      : t('batch_fee_monthly', batch.defaultFee.format())
    : null
  const subtitle = batch
    ? [scheduleLine(batch), fee, batch.active ? null : t('web_batch_ended')]
        .filter(Boolean)
        .join(' · ') || undefined
    : undefined
  const tabProps = { batchId, batch, reloadBatch: reload }

  function choose(k: BatchTab, focus = false) {
    setSearch(k === 'students' ? {} : { tab: k }, { replace: true })
    if (focus) tabRefs.current[k]?.focus()
  }

  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = TABS.indexOf(tab)
    const to =
      e.key === 'ArrowRight'
        ? TABS[(i + 1) % TABS.length]
        : e.key === 'ArrowLeft'
          ? TABS[(i - 1 + TABS.length) % TABS.length]
          : e.key === 'Home'
            ? TABS[0]
            : e.key === 'End'
              ? TABS[TABS.length - 1]
              : undefined
    if (!to) return
    e.preventDefault()
    choose(to, true)
  }

  return (
    <>
      <TopBar
        title={batch?.name ?? t('roster_title_fallback')}
        subtitle={subtitle}
        back="/batches"
        actions={
          batch ? (
            <Link
              className="icon-btn"
              to={paths.batchEdit(batchId)}
              aria-label={t('batch_edit_title')}
            >
              <EditIcon size={22} />
            </Link>
          ) : null
        }
      />

      <div
        className="tabs batch-tabs"
        role="tablist"
        aria-label={t('web_batch_sections')}
        onKeyDown={onTabKey}
      >
        {TABS.map((k) => (
          <button
            key={k}
            ref={(el) => {
              tabRefs.current[k] = el
            }}
            id={`batch-tab-${k}`}
            type="button"
            role="tab"
            aria-selected={tab === k}
            aria-controls="batch-tabpanel"
            tabIndex={tab === k ? 0 : -1}
            onClick={() => choose(k)}
          >
            {t(TAB_LABEL[k])}
          </button>
        ))}
      </div>

      <div
        id="batch-tabpanel"
        role="tabpanel"
        aria-labelledby={`batch-tab-${tab}`}
        tabIndex={0}
        className="batch-tabpanel"
      >
        {tab === 'students' ? <StudentsTab {...tabProps} /> : null}
        {tab === 'classes' ? <ClassesTab {...tabProps} /> : null}
        {tab === 'fees' ? <FeesTab {...tabProps} /> : null}
        {tab === 'exams' ? <ExamsTab {...tabProps} /> : null}
        {tab === 'notices' ? <NoticesTab {...tabProps} /> : null}
      </div>
      {flash ? <Snackbar text={flash.text} onDismiss={dismissFlash} /> : null}
    </>
  )
}
