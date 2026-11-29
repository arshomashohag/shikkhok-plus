/**
 * "What changes" when a teacher opens a coaching centre: shown in the
 * Open a coaching centre sheet before anything is created, so the person
 * knows that their own batches stay where they are.
 */
import { useT } from '../../../i18n/i18n'
import './centre.css'

const ITEMS = ['workspace', 'people', 'payroll', 'timetable'] as const

export function OpenCentreChanges() {
  const { t } = useT()
  return (
    <section className="centre-open-changes" aria-labelledby="oc-changes">
      <h3 id="oc-changes">{t('web_centre_open_changes')}</h3>
      <dl className="kv centre-open-list">
        {ITEMS.map((item) => (
          <div key={item}>
            <dt>{t(`web_centre_open_${item}`)}</dt>
            <dd>{t(`web_centre_open_${item}_body`)}</dd>
          </div>
        ))}
      </dl>
      <p className="help">{t('web_centre_open_manager')}</p>
    </section>
  )
}
