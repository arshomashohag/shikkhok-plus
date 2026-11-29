/**
 * Settings [v2]. Kept in this browser: language, theme and text size,
 * each a radio group that saves as soon as it is chosen. The account's,
 * which are the server's: **Sign-in & security** gathers the profile,
 * the username, the password, phone and email, and two-step
 * verification in one place. Then the help centre.
 */
import { useRef, type KeyboardEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { usePrefs, type TextScale, type ThemePref } from '../../core/prefs'
import { useT } from '../../i18n/i18n'
import { Section, TopBar } from '../../ui/components'
import { useOnline } from '../../core/useResource'
import { ChevronIcon, EditIcon, HelpIcon } from '../../ui/icons'
import { accountPaths } from '../family/reader'
import { helpPaths } from '../help/paths'
import { AccountEntries, MfaEntry } from './security'
import type { SettingsNotice } from './security/paths'
import './more.css'

/**
 * A segmented control that is a real radio group: one tab stop, arrow
 * keys move the choice (and save it), as WAI-ARIA's radio group does.
 */
function Segmented<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: V
  options: { value: V; label: string; lang?: string }[]
  onChange: (value: V) => void
}) {
  const group = useRef<HTMLDivElement>(null)
  const move = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0
    if (delta === 0) return
    e.preventDefault()
    const next = (index + delta + options.length) % options.length
    const option = options[next]
    if (!option) return
    onChange(option.value)
    group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus()
  }
  return (
    <div className="settings-seg" role="radiogroup" aria-label={label} ref={group}>
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          lang={o.lang}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => move(e, i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Settings() {
  const { t } = useT()
  const prefs = usePrefs()
  const online = useOnline()
  const offline = online ? null : t('more_needs_connection')
  const notice = (useLocation().state as SettingsNotice | null)?.notice ?? null
  const themes: { value: ThemePref; label: string }[] = [
    { value: 'system', label: t('web_settings_same_as_device') },
    { value: 'light', label: t('settings_theme_light') },
    { value: 'dark', label: t('settings_theme_dark') },
  ]
  const scales: { value: TextScale; label: string }[] = [
    { value: 'normal', label: t('web_settings_same_as_device') },
    { value: 'large', label: t('settings_text_large') },
    { value: 'largest', label: t('settings_text_largest') },
  ]
  return (
    <>
      <TopBar title={t('settings_title')} back="/more" />
      {notice ? (
        <div className="banner" role="status" style={{ marginBottom: 12 }}>
          {notice}
        </div>
      ) : null}
      <Section title={t('web_section_language')}>
        <Segmented
          label={t('web_language')}
          value={prefs.lang}
          onChange={(lang) => prefs.update({ lang })}
          options={[
            { value: 'bn', label: 'বাংলা', lang: 'bn' },
            { value: 'en', label: 'English', lang: 'en' },
          ]}
        />
        <p className="meta settings-note">{t('web_settings_language_note')}</p>
      </Section>
      <Section title={t('settings_section_theme')}>
        <Segmented
          label={t('settings_section_theme')}
          value={prefs.theme}
          onChange={(theme) => prefs.update({ theme })}
          options={themes}
        />
      </Section>
      <Section title={t('settings_section_text')}>
        <Segmented
          label={t('settings_section_text')}
          value={prefs.textScale}
          onChange={(textScale) => prefs.update({ textScale })}
          options={scales}
        />
        <p className="meta settings-note">{t('web_settings_saved_here')}</p>
      </Section>
      <Section title={t('web_settings_security')}>
        <ul className="card flush list">
          <li>
            {offline ? (
              <span className="row" aria-disabled="true" style={{ opacity: 0.55 }}>
                <EditIcon />
                <span className="grow">
                  <span className="title">{t('edit_profile_title')}</span>
                  <br />
                  <span className="meta">{offline}</span>
                </span>
                <ChevronIcon />
              </span>
            ) : (
              <Link className="row" to={accountPaths.profileEdit()}>
                <EditIcon />
                <span className="grow">
                  <span className="title">{t('edit_profile_title')}</span>
                  <br />
                  <span className="meta">{t('web_settings_profile_sub')}</span>
                </span>
                <ChevronIcon />
              </Link>
            )}
          </li>
          <AccountEntries offline={offline} />
          <MfaEntry offline={offline} />
        </ul>
      </Section>
      <Section title={t('settings_section_help')}>
        <ul className="card flush list">
          <li>
            <Link className="row" to={helpPaths.list()}>
              <HelpIcon />
              <span className="grow">
                <span className="title">{t('more_help')}</span>
                <br />
                <span className="meta">{t('more_help_sub')}</span>
              </span>
              <ChevronIcon />
            </Link>
          </li>
        </ul>
      </Section>
    </>
  )
}
