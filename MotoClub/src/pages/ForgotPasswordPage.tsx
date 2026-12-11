import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ApiError, api, getErrorMessage } from '../shared/api'
import { useLocale } from '../shared/i18n'
import { PageTitle } from '../shared/ui'
import './reference-account.css'

export default function ForgotPasswordPage() {
  const { t } = useLocale()
  const [busy, setBusy] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [email, setEmail] = useState('')
  const notFound = error instanceof ApiError && error.code === 'RESET_ACCOUNT_NOT_FOUND'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(null); setAccepted(false)
    try { await api('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }); setAccepted(true) }
    catch (err) { setError(err) }
    finally { setBusy(false) }
  }
  return <section className="panel mc-auth-card">
    <PageTitle eyebrow="MotoClub" title={t('Восстановить пароль')} description={t('Укажите email вашего аккаунта. Ссылка позволит установить новый пароль.')} />
    <form className="auth-form mc-auth-form" onSubmit={submit} aria-busy={busy}>
      <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} disabled={busy} value={email} onChange={event => { setEmail(event.target.value); setError(null); setAccepted(false) }} /></label>
      {error != null && <p className="form-error" role="alert">{getErrorMessage(error)}</p>}
      {notFound && <Link className="button button-secondary" to="/register" state={{ registrationEmail: email.trim() }}>{t('Создать аккаунт')}</Link>}
      {accepted && <p className="success-message" role="status">{t('Запрос на отправку ссылки принят. Проверьте почту и папку «Спам». Ссылка действует 30 минут.')}</p>}
      <button className="button button-primary" disabled={busy}>{t(busy ? 'Подождите…' : 'Запросить ссылку')}</button>
      <Link to="/login">{t('Вернуться ко входу')}</Link>
    </form>
  </section>
}
