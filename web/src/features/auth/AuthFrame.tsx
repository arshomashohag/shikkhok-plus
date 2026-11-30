/**
 * The frame around sign-in, sign-up and the screens that stand before
 * the app (the username gate, "Continue as", the sign-up address step),
 * as the v2 boards draw it [Auth-SignIn-M/D, Auth-SignUp-D].
 *
 * Every signed-out screen carries the **EN | বাংলা switch and Help** in
 * its top bar. The switch sets the app's language preference
 * (`core/prefs.tsx`), the same one Settings sets, so the choice outlives
 * sign-in. Help opens a sheet of ways out for someone who cannot get in;
 * it never needs a session.
 *
 * On a wide window, a sign-in or sign-up screen sits beside a brand
 * panel; a gate does not, because a signed-in person blocked by a task
 * has no use for what ShikkhokPlus is for.
 */
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { HELP_LINE } from '../../core/helpLine'
import { useOptionalPrefs } from '../../core/prefs'
import { useT } from '../../i18n/i18n'
import { Sheet } from '../../ui/components'
import {
  BackIcon,
  CheckCircleIcon,
  HelpIcon,
  MailIcon,
  PhoneIcon,
  ShieldIcon,
  UsersIcon,
  WalletIcon,
} from '../../ui/icons'
import './auth.css'

export { MarkOnBlue } from './MarkOnBlue'

/** The mark in its on-light colours, for the top bar and the brand panel. */
export function MarkOnLight({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size + 1} viewBox="24 20 66 68" aria-hidden="true">
      <circle cx="40" cy="33" r="9" fill="#1D4F91" />
      <path d="M28 84V56a12 12 0 0 1 24 0v28Z" fill="#1D4F91" />
      <circle cx="64" cy="42" r="7" fill="#5B8BD0" />
      <path d="M54 84V63a10 10 0 0 1 20 0v21Z" fill="#5B8BD0" />
      <path
        d="M46 72L53 80L79 41.5"
        fill="none"
        stroke="#fff"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M46 72L53 80L79 41.5"
        fill="none"
        stroke="#1D4F91"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polygon points="85.6,31.8 84.7,42.1 76.4,36.5" fill="#5B8BD0" />
    </svg>
  )
}

function Brand() {
  return (
    <span className="auth2-mark" lang="en">
      <MarkOnLight />
      ShikkhokPlus
    </span>
  )
}

/**
 * EN | বাংলা. Each button names its language in that language, with its
 * own `lang`, so a screen reader reads বাংলা in Bangla.
 */
export function LanguageSwitch() {
  const { t, lang } = useT()
  const prefs = useOptionalPrefs()
  return (
    <div className="auth2-lang" role="group" aria-label={t('web_language')}>
      <button
        type="button"
        lang="en"
        aria-pressed={lang === 'en'}
        onClick={() => prefs?.update({ lang: 'en' })}
      >
        EN
      </button>
      <button
        type="button"
        lang="bn"
        aria-pressed={lang === 'bn'}
        onClick={() => prefs?.update({ lang: 'bn' })}
      >
        বাংলা
      </button>
    </div>
  )
}

/**
 * Ways out for someone who cannot sign in: a person to call first
 * (Decisions #16), then the two self-serve routes. The help line's
 * hours are not settled, so the row shows the number rather than hours.
 */
function HelpSheet({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  return (
    <Sheet title={t('web_auth_help_title')} onClose={onClose}>
      <nav aria-label={t('web_auth_help_options')}>
        <ul className="auth2-help-list">
          <li>
            <a href={`tel:${HELP_LINE.tel}`}>
              <span className="ic">
                <PhoneIcon />
              </span>
              <span className="txt">
                <span className="t">{t('web_auth_help_call')}</span>
                <span className="s">{HELP_LINE.display}</span>
              </span>
            </a>
          </li>
          <li>
            <Link to="/signin/code" onClick={onClose}>
              <span className="ic">
                <MailIcon />
              </span>
              <span className="txt">
                <span className="t">{t('web_auth_help_no_code')}</span>
                <span className="s">{t('web_auth_help_no_code_sub')}</span>
              </span>
            </Link>
          </li>
          <li>
            <Link to="/signin" onClick={onClose}>
              <span className="ic">
                <UsersIcon />
              </span>
              <span className="txt">
                <span className="t">{t('web_auth_help_number_changed')}</span>
                <span className="s">{t('web_auth_help_number_changed_sub')}</span>
              </span>
            </Link>
          </li>
        </ul>
      </nav>
      <button type="button" className="btn btn-outline btn-block" onClick={onClose}>
        {t('web_auth_close')}
      </button>
    </Sheet>
  )
}

function HelpButton() {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="auth2-ghost"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <HelpIcon size={18} />
        {t('web_auth_help')}
      </button>
      {open ? <HelpSheet onClose={() => setOpen(false)} /> : null}
    </>
  )
}

/** The step bar and its words: "Step 2 of 5 · Create account". */
export function StepHead({ step, of, label }: { step: number; of: number; label: string }) {
  return (
    <>
      <ol className="auth2-steps" aria-hidden="true">
        {Array.from({ length: of }, (_, i) => (
          <li key={i} className={i < step ? 'on' : undefined} />
        ))}
      </ol>
      <p className="auth2-over">{label}</p>
    </>
  )
}

function BrandPanel() {
  const { t } = useT()
  const points = [
    ['web_auth_point2_attendance', 'web_auth_point2_attendance_sub', CheckCircleIcon],
    ['web_auth_point2_payments', 'web_auth_point2_payments_sub', WalletIcon],
    ['web_auth_point2_private', 'web_auth_point2_private_sub', ShieldIcon],
  ] as const
  return (
    <aside className="auth2-brand" aria-label={t('web_auth_about')}>
      <Brand />
      <div>
        <p className="auth2-display">{t('web_auth_display')}</p>
        <p className="auth2-brand-sub">{t('web_auth_tagline')}</p>
      </div>
      <ul className="auth2-points">
        {points.map(([title, sub, Icon]) => (
          <li key={title}>
            <span className="ic">
              <Icon />
            </span>
            <div>
              <p className="t">{t(title)}</p>
              <p className="s">{t(sub)}</p>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  )
}

export interface AuthBack {
  /** The button's accessible name, e.g. "Back to sign in". */
  label: string
  onClick: () => void
}

export function AuthFrame({
  children,
  wide,
  back,
  help = true,
  brand = true,
  trailing,
}: {
  children: ReactNode
  wide?: boolean
  /** A Back button in place of the mark, for a step after the first. */
  back?: AuthBack
  /** Help is offered on every signed-out screen; a gate passes false. */
  help?: boolean
  /** The brand panel beside the form on a wide window. */
  brand?: boolean
  /** More in the top bar, after the switch: a gate's Sign out. */
  trailing?: ReactNode
}) {
  return (
    <div className={brand ? 'auth2 split' : 'auth2'}>
      {brand ? <BrandPanel /> : null}
      <div className="auth2-main">
        <header className="auth2-top">
          {back ? (
            <button
              type="button"
              className="auth2-back"
              aria-label={back.label}
              onClick={back.onClick}
            >
              <BackIcon size={22} />
            </button>
          ) : (
            <Brand />
          )}
          <span className="grow" />
          <div className="auth2-top-tools">
            <LanguageSwitch />
            {help ? <HelpButton /> : null}
            {trailing}
          </div>
        </header>
        <main className="auth2-body">
          <div className={wide ? 'auth2-card wide' : 'auth2-card'}>{children}</div>
        </main>
      </div>
    </div>
  )
}
