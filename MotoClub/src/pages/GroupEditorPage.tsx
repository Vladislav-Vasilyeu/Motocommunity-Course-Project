import './group-chat.css'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { t, useLocale } from '../shared/i18n'
import { EmptyState, ErrorState, LoadingState } from '../shared/ui'
import { chatText as c } from '../features/realtime/copy'
import type { ChatGroup } from '../features/realtime/types'

export default function GroupEditorPage() {
  useLocale()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function create(event: FormEvent) {
    event.preventDefault()
    if (busy || !name.trim()) return
    setBusy(true); setError('')
    try {
      const { group } = await api<{ group: ChatGroup }>('/api/groups', { method: 'POST', body: JSON.stringify({ name: name.trim() }) })
      navigate(`/groups/${group.id}/settings`, { replace: true })
    } catch (cause) { setError(getErrorMessage(cause)) }
    finally { setBusy(false) }
  }
  if (loading) return <LoadingState/>
  if (!user) return <EmptyState title={c('Создать группу')} description={t('Войдите, чтобы прочитать сообщения.')} action={<Link to="/login" className="button button-primary">{t('Войти')}</Link>}/>
  return <div className="mc-group-editor-page">
    <header className="mc-chat-header"><Link className="button button-quiet" to="/messages">← {t('К сообщениям')}</Link><h1>{c('Создать группу')}</h1></header>
    <form className="panel group-create" onSubmit={create} aria-busy={busy}>
      <label>{c('Название группы')}<input autoFocus maxLength={100} required value={name} disabled={busy} onChange={event => setName(event.target.value)}/></label>
      <button className="button button-primary" disabled={busy || !name.trim()}>{c(busy ? 'Создаём…' : 'Создать группу')}</button>
    </form>
    {error && <ErrorState message={error}/>}
  </div>
}
