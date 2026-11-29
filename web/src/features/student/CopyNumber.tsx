/**
 * "Give your teacher this number": the account's phone, large, with a
 * Copy button that says when it worked and when it did not. Shown on an
 * empty family home, where the next step is the teacher adding the number.
 */
import { useState } from 'react'
import { copyText } from '../../core/codes'
import { useT } from '../../i18n/i18n'

export function CopyNumber({ shown, raw }: { shown: string; raw: string }) {
  const { t } = useT()
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  return (
    <div className="card copy-number">
      <span className="hero-amount" style={{ margin: 0 }}>
        {shown}
      </span>
      <button
        type="button"
        className="btn btn-tonal btn-small"
        aria-label={t('web_family_copy_number', shown)}
        onClick={() => void copyText(raw).then((ok) => setState(ok ? 'copied' : 'failed'))}
      >
        {state === 'copied' ? t('web_pay_copied') : t('pay_copy')}
      </button>
      {state === 'failed' ? (
        <span className="field-error" role="alert">
          {t('web_pay_copy_failed')}
        </span>
      ) : null}
      {state === 'copied' ? (
        <span className="visually-hidden" role="status">
          {t('web_pay_copied')}
        </span>
      ) : null}
    </div>
  )
}
