import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { ApiError, api, getErrorMessage } from '../shared/api'
import { useLocale } from '../shared/i18n'
import PasswordInput from '../shared/PasswordInput'
import { PageTitle } from '../shared/ui'
import './reference-account.css'

export default function ResetPasswordPage() {
  const { t } = useLocale()
  const { hash } = useLocation()
  const { signOut } = useAuth()
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? ''
  const validToken = /^[A-Za-z0-9_-]{43}$/.test(token)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const password = String(data.get('password') ?? '')
    const passwordConfirm = String(data.get('passwordConfirm') ?? '')
    if (password !== passwordConfirm) { setError(t('Пароли не совпадают')); return }
    setBusy(true); setError('')
    try {
      await api('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password, passwordConfirm }) })
      form.reset(); setDone(true)
      // Clear the cached user too; the server already revoked every session.
      await signOut().catch(() => undefined)
    } catch (err) { setError(getErrorMessage(err)); if (err instanceof ApiError && err.code === 'INVALID_RESET_TOKEN') setInvalid(true) }
    finally { setBusy(false) }
  }
  return <section className="panel mc-auth-card">
    <meta name="referrer" content="no-referrer" />
    <PageTitle eyebrow="MotoClub" title={t('Новый пароль')} description={t('Пароль должен содержать от 10 до 128 символов')} />
    {done ? <div className="auth-form"><p className="success-message" role="status">{t('Пароль изменён. Войдите с новым паролем. Все прежние сессии завершены.')}</p><Link className="button button-primary" to="/login">{t('Войти')}</Link></div>
      : !validToken || invalid ? <div className="auth-form"><p className="form-error" role="alert">{t('Ссылка недействительна, уже использована или срок её действия истёк. Запросите новую.')}</p><Link to="/forgot-password">{t('Запросить новую ссылку')}</Link></div>
      : <form className="auth-form mc-auth-form" onSubmit={submit} aria-busy={busy}>
        <label>{t('Новый пароль')}<PasswordInput strengthPolicy name="password" autoComplete="new-password" required minLength={10} maxLength={128} disabled={busy} /></label>
        <label>{t('Повторите пароль')}<PasswordInput name="passwordConfirm" autoComplete="new-password" required minLength={10} maxLength={128} disabled={busy} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary" disabled={busy}>{t(busy ? 'Сохраняю…' : 'Сохранить пароль')}</button>
        <Link to="/login">{t('Вернуться ко входу')}</Link>
      </form>}
  </section>
}
