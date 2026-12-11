import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { api, API_URL, getErrorMessage } from '../../shared/api'
import { useLocale } from '../../shared/i18n'
import { confirmAction } from '../../shared/confirm'
import { ErrorState, LoadingState } from '../../shared/ui'
import { usePageResource } from '../../pages/usePageResource'
import PasswordInput from '../../shared/PasswordInput'

type DeletionStatus = { hasPassword: boolean; ownsSharedData: boolean; scheduledAt: string | null; proposedDeadline: string; freshGoogle: boolean }
export default function AccountDeletion({ revision }: { revision: number }) {
  const { user, signOut } = useAuth()
  const { t, intlLocale } = useLocale()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const resource = usePageResource<DeletionStatus>(user?.role !== 'ADMIN' ? '/api/auth/account-deletion' : null, `${user?.id ?? ''}:${revision}`)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!user || user.role === 'ADMIN') return null
  const status = resource.data
  const date = status ? new Intl.DateTimeFormat(intlLocale, { dateStyle: 'long', timeStyle: 'long', timeZone: 'UTC' }).format(new Date(status.proposedDeadline)) : ''
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!status || busy) return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      if (!await confirmAction(t('Удаление запланируется на {date}. Вы выйдете из всех сессий. Новый вход до срока отменит удаление. После срока данные восстановить нельзя.', { date }), { title: t('Удаление аккаунта'), confirmLabel: t('Запланировать удаление'), danger: true })) return
      const result = await api<{ scheduledAt: string }>('/api/auth/account-deletion', { method: 'POST', body: JSON.stringify({ ...data, confirm: true }) })
      // The scheduling endpoint already revoked all sessions and cleared its cookie.
      await signOut().catch(() => {})
      navigate('/login', { replace: true, state: { deletionScheduledAt: result.scheduledAt } })
    } catch (e) { setError(getErrorMessage(e)) }
    finally { setBusy(false) }
  }
  return <section className="panel settings-panel" aria-labelledby="account-deletion-title">
    <h2 id="account-deletion-title">{t('Удаление аккаунта')}</h2>
    {params.get('deletionCancelled') === '1' && <p role="status" className="success-message">{t('Удаление аккаунта отменено. Ваш аккаунт сохранён.')}</p>}
    <p>{t('Аккаунт будет удалён через один календарный месяц. Новый вход с паролем или через Google до срока автоматически отменит удаление.')}</p>
    <p className="settings-note">{t('Запрос завершит все сессии. После срока будут безвозвратно удалены профиль, гараж, публикации, объявления, сообщения и связанные персональные данные.')}</p>
    {resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={resource.error} onRetry={resource.reload} /> : status && <>
      <p>{t('Если отправить запрос сейчас, срок удаления: {date}', { date })}</p>
      {status.ownsSharedData ? <p role="status">{t('Сначала передайте владение клубами и групповыми чатами другому пользователю')}</p> : !status.hasPassword && !status.freshGoogle ? <>
        <p>{t('Для удаления повторно войдите через Google, вернитесь в настройки и подтвердите email в течение 10 минут.')}</p>
        <a className="button button-secondary" href={`${API_URL}/api/auth/google/start?mode=login`}>{t('Повторно войти через Google')}</a>
      </> : <form className="form-grid" onSubmit={submit}>
        {status.hasPassword ? <label>{t('Текущий пароль')}<PasswordInput name="password" required autoComplete="current-password" maxLength={128} disabled={busy} /></label> : <label>{t('Введите email аккаунта для подтверждения')}<input name="email" type="email" required maxLength={254} autoComplete="email" disabled={busy} /></label>}
        <button className="button button-secondary" disabled={busy}>{t(busy ? 'Сохраняю…' : 'Запланировать удаление')}</button>
      </form>}
    </>}
    {error && <ErrorState message={error} />}
  </section>
}
