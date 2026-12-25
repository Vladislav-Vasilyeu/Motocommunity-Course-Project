import Icon from '../shared/Icon'
import './reference-account.css'
import { t, useLocale } from '../shared/i18n'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import googleLogo from '../assets/google-g.svg'
import { useAuth } from '../features/auth/AuthProvider'
import { API_URL, ApiError, api, getErrorMessage } from '../shared/api'
import { formObject } from '../shared/types'
import { PageTitle } from '../shared/ui'
import './AuthPage.css'
import PasswordInput from '../shared/PasswordInput'
import { safeReturnTo } from '../shared/auth-return'

function getGoogleError(code: string | null) {
  switch (code) {
    case 'account_deleted': return t('Срок восстановления аккаунта истёк. Аккаунт удаляется без возможности восстановления.')
    case 'blocked': return t('Аккаунт заблокирован администратором')
    case 'cancelled':
      return t("Вход через Google отменён. Вы можете попробовать снова.")
    case 'expired':
      return t("Срок действия запроса истёк. Начните вход через Google заново.")
    case 'email_in_use':
      return t("Этот email уже зарегистрирован. Войдите с паролем, затем подключите Google в настройках. После этого вы сможете входить через Google.")
    case 'failed':
      return t("Не удалось войти через Google. Попробуйте снова.")
    default:
      return ''
  }
}

export default function AuthPage() {
  const { intlLocale } = useLocale()
  const { pathname, state: locationState } = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, signIn, signUp, loading } = useAuth()
  const isRegister = pathname === '/register'
  const returnTo = safeReturnTo(searchParams.get('returnTo'))
  const alternateParams = new URLSearchParams()
  if (searchParams.has('returnTo')) alternateParams.set('returnTo', returnTo)
  if (isRegister && searchParams.get('googleError') === 'email_in_use') alternateParams.set('googleError', 'email_in_use')
  const alternateAuth = `${isRegister ? '/login' : '/register'}${alternateParams.size ? `?${alternateParams}` : ''}`
  const requestedEmail = typeof locationState?.registrationEmail === 'string' ? locationState.registrationEmail.trim() : ''
  const registrationEmail = requestedEmail.length <= 254 && /^\S+@\S+\.\S+$/.test(requestedEmail) ? requestedEmail : ''
  const deletionDate = typeof locationState?.deletionScheduledAt === 'string' ? new Date(locationState.deletionScheduledAt) : null
  const deletionDeadline = deletionDate && Number.isFinite(deletionDate.getTime())
    ? new Intl.DateTimeFormat(intlLocale, { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(deletionDate) + ' UTC'
    : null
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [googleEnabled, setGoogleEnabled] = useState(false)
  const pendingGoogleLink = useRef(false)
  const googleError = getGoogleError(searchParams.get('googleError'))

  useEffect(() => { setError('') }, [pathname])

  useEffect(() => {
    if (loading || user) return
    const controller = new AbortController()
    api<{ enabled: boolean }>('/api/auth/google', { signal: controller.signal })
      .then(({ enabled }) => { if (!controller.signal.aborted) setGoogleEnabled(enabled) })
      .catch(() => { if (!controller.signal.aborted) setGoogleEnabled(false) })
    return () => controller.abort()
  }, [loading, user])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = formObject(event.currentTarget)
    pendingGoogleLink.current ||= !isRegister && searchParams.get('googleError') === 'email_in_use'
    setBusy(true)
    setError('')
    if (searchParams.has('googleError')) {
      const next = new URLSearchParams(searchParams)
      next.delete('googleError')
      setSearchParams(next, { replace: true })
    }
    try {
      if (isRegister) await signUp(String(data.displayName), String(data.email), String(data.password))
      else await signIn(String(data.email), String(data.password))
      navigate(pendingGoogleLink.current ? '/settings?connectGoogle=1' : returnTo, { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'USER_BLOCKED') { navigate('/blocked', { replace: true }); return }
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="loading-block">{t("Проверяю сессию…")}</div>
  if (user) return <div className="panel callout">{t("Вы вошли как")}{' '}{user.displayName}. <Link to="/profile">{t("Открыть профиль")}</Link></div>

  return (
    <section className="panel mc-auth-card">
      <div className="mc-auth-symbol"><Icon name="bike" size={52}/></div>
      <PageTitle
        eyebrow="MotoClub"
        title={isRegister ? t("Создать аккаунт") : t("Войти")}
        description={isRegister ? t("Присоединяйтесь к сообществу райдеров.") : t("Войдите, чтобы публиковать и сохранять изменения.")}
      />
      <form className="auth-form mc-auth-form" key={pathname} onSubmit={submit}>
        {!isRegister && deletionDeadline && <p className="success-message" role="status">{t('Удаление запланировано на {date}. Войдите до этого срока, чтобы сохранить аккаунт.', { date: deletionDeadline })}</p>}
        {googleError && <p className="form-error" role="alert">{t(googleError)}</p>}
        {isRegister && (
          <label>{t("Имя")}<input name="displayName" minLength={2} maxLength={60} autoComplete="name" required /></label>
        )}
        <label>Email<input name="email" type="email" maxLength={254} autoComplete="email" defaultValue={isRegister ? registrationEmail : ''} required /></label>
        <label>
          {' '}{t("Пароль")}{' '}<PasswordInput strengthPolicy={isRegister} name="password" minLength={10} maxLength={128}
            autoComplete={isRegister ? 'new-password' : 'current-password'} required />
        </label>
        {!isRegister && <Link to="/forgot-password">{t('Забыли пароль?')}</Link>}
        {error && <p className="form-error" role="alert">{t(error)}</p>}
        <button className="button button-primary" disabled={busy}>
          {busy ? t("Подождите…") : isRegister ? t("Создать аккаунт") : t("Войти")}
        </button>
        {googleEnabled && (
          <a className="button auth-google" href={`${API_URL}/api/auth/google/start?mode=${isRegister ? 'register' : 'login'}`}>
            <img src={googleLogo} alt="" width={20} height={20} />
            {' '}{t("Продолжить с Google")}{' '}</a>
        )}
        <p>
          {isRegister ? t("Уже зарегистрированы?") : t("Впервые в MotoClub?")}{' '}
          <Link to={alternateAuth}>{isRegister ? t("Войти") : t("Создать аккаунт")}</Link>
        </p>
      </form>
    </section>
  )
}
