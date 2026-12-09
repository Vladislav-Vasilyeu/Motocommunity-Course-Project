import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, getErrorMessage } from '../shared/api'
import { useLocale } from '../shared/i18n'
import { PageTitle } from '../shared/ui'
import './reference-account.css'

export default function ForgotPasswordPage() {
  const { t } = useLocale()
  const [busy, setBusy] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = String(new FormData(event.currentTarget).get('email') ?? '')
    setBusy(true); setError(''); setAccepted(false)
    try { await api('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }); setAccepted(true) }
    catch (err) { setError(getErrorMessage(err)) }
    finally { setBusy(false) }
  }
  return <section className="panel mc-auth-card">
    <PageTitle eyebrow="MotoClub" title={t('Восстановить пароль')} description={t('Укажите email вашего аккаунта. Ссылка позволит установить новый пароль.')} />
    <form className="auth-form mc-auth-form" onSubmit={submit} aria-busy={busy}>
      <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} disabled={busy} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {accepted && <p className="success-message" role="status">{t('Запрос принят. Если этот email связан с доступным аккаунтом, на него придёт ссылка для смены пароля. Проверьте также папку «Спам». Ссылка действует 30 минут.')}</p>}
      <button className="button button-primary" disabled={busy}>{t(busy ? 'Подождите…' : 'Запросить ссылку')}</button>
      <Link to="/login">{t('Вернуться ко входу')}</Link>
    </form>
  </section>
}
