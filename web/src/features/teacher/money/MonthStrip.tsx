/**
 * A seat's last months as a strip: glyph, month, and the state in words
 * for a reader. Shared by the teacher's progress tab and the family's own
 * fees. Every state is the server's.
 */
import { formatMonthYear, formatShortMonth } from '../../../core/format'
import { useT } from '../../../i18n/i18n'
import { STRIP_GLYPH, STRIP_WORD, type MonthCell } from './fees'

/** The last six months, one cell each: glyph, month, and the state in words for a reader. */
export function MonthStrip({ months }: { months: MonthCell[] }) {
  const { t, lang } = useT()
  return (
    <section className="card" style={{ marginTop: 12 }} aria-labelledby="fee-strip-title">
      <div className="label" id="fee-strip-title">
        {t('fee_strip_title')}
      </div>
      <ul className="money-strip">
        {months.map((m) => {
          const word = t(STRIP_WORD[m.kind])
          return (
            <li
              key={m.period}
              className={`money-strip-cell strip-${m.kind}`}
              aria-label={t('fee_strip_cell_desc', formatMonthYear(m.period, lang), word)}
              title={word}
            >
              <span className="money-strip-glyph" aria-hidden="true">
                {STRIP_GLYPH[m.kind]}
              </span>
              <span aria-hidden="true">{formatShortMonth(m.period, lang)}</span>
            </li>
          )
        })}
      </ul>
      <p className="meta" style={{ margin: 0 }}>
        {t('fee_strip_legend')}
      </p>
    </section>
  )
}
