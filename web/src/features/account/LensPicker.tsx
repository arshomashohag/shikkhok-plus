/**
 * "Continue as": shown once to someone holding more than one lens
 * [Auth-LensPicker-M/D].
 *
 * One card per lens the server reported, with its icon and count. The
 * choice is remembered in this browser (`session.tsx`, `sp.lens`), which
 * the page says, with where to switch later; and there is always a way
 * out, Sign out. The lens only shapes navigation: the server computes
 * what each one may see per request [TC-11] [D-2].
 */
import { useT } from '../../i18n/i18n'
import { useSession, type Lens, type LensOption } from '../../session/session'
import { BuildingIcon, GraduationIcon, LogOutIcon, TeacherIcon, UsersIcon } from '../../ui/icons'
import { AuthFrame } from '../auth/AuthFrame'

const LENS_ICONS: Record<Lens, typeof TeacherIcon> = {
  teacher: TeacherIcon,
  class_teacher: BuildingIcon,
  student: GraduationIcon,
  guardian: UsersIcon,
}

export function LensPicker({ options }: { options: LensOption[] }) {
  const { t } = useT()
  const { session, chooseLens, signOut } = useSession()
  const name = session.state === 'ready' ? session.me.self_name?.trim() : null
  return (
    <AuthFrame brand={false} help={false}>
      {name ? (
        <p className="auth2-small" style={{ marginTop: 0 }}>
          {t('web_auth_signed_in_as')} <strong>{name}</strong>
        </p>
      ) : null}
      <h1>{t('lens_picker_title')}</h1>
      <p className="auth2-lead">{t('web_lens_picker_body')}</p>
      <nav aria-label={t('web_lens_picker_nav')}>
        <ul className="auth2-lenses">
          {options.map((o) => {
            const Icon = LENS_ICONS[o.lens]
            return (
              <li key={o.lens}>
                <button type="button" className="auth2-lens" onClick={() => chooseLens(o.lens)}>
                  <span className="ic">
                    <Icon size={24} />
                  </span>
                  <span className="txt">
                    <span className="name">{t(`lens_${o.lens}`)}</span>
                    <span className="sub">{t(`lens_${o.lens}_count`, o.count)}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
      <p className="auth2-small">{t('web_lens_picker_remembered')}</p>
      <div className="auth2-actions">
        <button type="button" className="btn btn-outline btn-block" onClick={signOut}>
          <LogOutIcon size={18} />
          {t('web_auth_sign_out')}
        </button>
      </div>
    </AuthFrame>
  )
}
