import AutoTextarea from '../shared/AutoTextarea'
import './reference-account.css'
import './routes-messages.css'
import './group-chat.css'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { t, useLocale, getIntlLocale } from '../shared/i18n'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'
import { useDebouncedValue, usePageResource } from './usePageResource'
import { useRealtimeEvent } from '../features/realtime/useRealtimeEvent'
import { chatText as c } from '../features/realtime/copy'
import type { GroupHistory, GroupMessage } from '../features/realtime/types'

const unique = (items: GroupMessage[]) => [...new Map(items.map(item => [item.id, item])).values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
type State = { key: string; data?: GroupHistory; error: string; unavailable: boolean }

export default function GroupChatPage() {
  useLocale()
  const { groupId } = useParams()
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const key = `${user?.id ?? ''}:${groupId ?? ''}`
  const active = useRef(key)
  useLayoutEffect(() => { active.current = key }, [key])
  const endpoint = `/api/groups/${encodeURIComponent(groupId ?? '')}`
  const [state, setState] = useState<State>({ key: '', error: '', unavailable: false })
  const [revision, setRevision] = useState(0)
  const [draft, setDraft] = useState({ key: '', text: '' })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState({ key: '', text: '' })
  const [query, setQuery] = useState('')
  const [name, setName] = useState({ key: '', value: '' })
  const log = useRef<HTMLOListElement>(null)
  const scrollJournal = useRef({ key: '', top: 0, height: 0, nearBottom: true, lastId: '' })
  const prepend = useRef<{ key: string; top: number; height: number } | null>(null)
  const sent = useRef('')
  const search = useDebouncedValue(query.trim())
  const people = usePageResource<{ users: { id: string; displayName: string }[] }>(user && search.length >= 2 ? `/api/users?search=${encodeURIComponent(search)}` : null, user?.id)
  const current = state.key === key ? state : undefined
  const data = current?.data
  const owner = data?.group.ownerId === user?.id
  const content = draft.key === key ? draft.text : ''
  const groupName = name.key === key ? name.value : data?.group.name ?? ''
  const pending = busy === key
  const reload = () => setRevision(value => value + 1)
  useLayoutEffect(() => {
    const element = log.current
    if (!element || !data) return
    const previous = scrollJournal.current
    const last = data.messages.at(-1)
    const anchor = prepend.current
    if (previous.key !== key) {
      element.scrollTop = element.scrollHeight
    } else if (anchor?.key === key) {
      element.scrollTop = anchor.top + element.scrollHeight - anchor.height
    } else if (sent.current === key || (last?.id !== previous.lastId && (previous.nearBottom || last?.senderId === user?.id))) {
      element.scrollTop = element.scrollHeight
    } else {
      element.scrollTop = previous.top
    }
    prepend.current = null
    sent.current = ''
    scrollJournal.current = {
      key, top: element.scrollTop, height: element.scrollHeight,
      nearBottom: element.scrollHeight - element.clientHeight - element.scrollTop <= 80,
      lastId: last?.id ?? '',
    }
  }, [data?.messages, key, user?.id])
  useEffect(() => {
    if (!user || !groupId) return
    const controller = new AbortController()
    api<GroupHistory>(`${endpoint}/messages`, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setState(previous => previous.key === key && previous.unavailable ? previous : ({ key, error: '', unavailable: false,
        data: previous.key === key && previous.data ? { ...result, messages: unique([...previous.data.messages, ...result.messages]), nextCursor: previous.data.nextCursor } : result,
      }))
    }).catch((cause: unknown) => { if (!controller.signal.aborted) setState({ key, error: getErrorMessage(cause), unavailable: false }) })
    return () => controller.abort()
  }, [endpoint, key, groupId, user?.id, revision])
  useRealtimeEvent<GroupMessage>('group:message', message => {
    if (message.groupId !== groupId) return
    if (!data) { reload(); return }
    setState(previous => previous.key === key && previous.data ? { ...previous, data: { ...previous.data, messages: unique([...previous.data.messages, message]) } } : previous)
  })
  useRealtimeEvent<{ groupId: string }>('group:changed', event => { if (event.groupId === groupId) reload() })
  useRealtimeEvent<{ groupId: string }>('group:removed', event => {
    if (event.groupId === groupId) setState({ key, error: '', unavailable: true })
  })
  useRealtimeEvent('connect', () => { setState({ key: '', error: '', unavailable: false }); reload() })

  async function operation(path: string, method: string, body?: object, leave = false) {
    if (pending) return
    const requestKey = key
    setBusy(requestKey); setError({ key, text: '' })
    try {
      await api(`${endpoint}${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })
      if (active.current !== requestKey) return
      if (leave) navigate('/messages')
      else { setQuery(''); reload() }
    } catch (cause) { if (active.current === requestKey) setError({ key, text: getErrorMessage(cause) }) }
    finally { setBusy(value => value === requestKey ? '' : value) }
  }
  async function send(event: FormEvent) {
    event.preventDefault()
    if (!content.trim() || pending) return
    const requestKey = key
    setBusy(key); setError({ key, text: '' })
    try {
      const result = await api<{ message: GroupMessage }>(`${endpoint}/messages`, { method: 'POST', body: JSON.stringify({ content: content.trim() }) })
      if (active.current !== requestKey) return
      sent.current = key
      setState(previous => previous.key === key && previous.data ? { ...previous, data: { ...previous.data, messages: unique([...previous.data.messages, result.message]) } } : previous)
      setDraft({ key, text: '' })
    } catch (cause) { if (active.current === requestKey) setError({ key, text: getErrorMessage(cause) }) }
    finally { setBusy(value => value === requestKey ? '' : value) }
  }
  async function older() {
    if (!data?.nextCursor || pending) return
    const requestKey = key
    setBusy(key); setError({ key, text: '' })
    try {
      const result = await api<GroupHistory>(`${endpoint}/messages?cursor=${encodeURIComponent(data.nextCursor)}`)
      if (active.current === requestKey) {
        const element = log.current
        if (element) prepend.current = { key, top: element.scrollTop, height: element.scrollHeight }
        setState(previous => previous.key === key && previous.data ? { ...previous, data: { ...previous.data, messages: unique([...result.messages, ...previous.data.messages]), nextCursor: result.nextCursor } } : previous)
      }
    } catch (cause) { if (active.current === requestKey) setError({ key, text: getErrorMessage(cause) }) }
    finally { setBusy(value => value === requestKey ? '' : value) }
  }
  if (authLoading) return <LoadingState/>
  if (!user) return <EmptyState title={c('Групповой чат')} description={t('Войдите, чтобы прочитать сообщения.')} action={<Link className="button button-primary" to="/login">{t('Войти')}</Link>}/>
  if (current?.unavailable) return <EmptyState title={c('Группа недоступна')} description={c('Вы больше не участник этой группы.')} action={<Link to="/messages" className="button button-primary">{t('К сообщениям')}</Link>}/>
  return <div className="messages-feature mc-account-page">
    <Link className="feature-back" to="/messages">{t('← Все сообщения')}</Link>
    <PageTitle eyebrow={c('Групповой чат')} title={data?.group.name ?? c('Группа')} description={c('Разговор с участниками группы.')} action={<button className="button button-secondary" onClick={reload} disabled={pending}>{t('Обновить')}</button>}/>
    {current?.error ? <ErrorState message={current.error} onRetry={reload}/> : !data ? <LoadingState/> : <div className="group-chat-grid">
      <section className="panel conversation-panel">
        {data.nextCursor && <button className="button button-secondary" onClick={() => void older()} disabled={pending}>{t('Загрузить более ранние сообщения')}</button>}
        {!data.messages.length && <EmptyState title={t('Начните разговор')} description={t('Первое сообщение появится здесь после отправки.')}/>}
        <ol ref={log} className="conversation-log" style={{ overflowAnchor: 'none' }} onScroll={event => {
          const element = event.currentTarget
          scrollJournal.current = { ...scrollJournal.current, key, top: element.scrollTop, height: element.scrollHeight,
            nearBottom: element.scrollHeight - element.clientHeight - element.scrollTop <= 80 }
        }} aria-label={t('История сообщений')} aria-live="polite" aria-relevant="additions">{data.messages.map(message => <li key={message.id} className={`message-bubble ${message.senderId === user.id ? 'message-own' : ''}`}><strong>{message.senderId === user.id ? t('Вы') : message.sender.displayName}</strong><p>{message.content}</p><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString(getIntlLocale(), { dateStyle: 'short', timeStyle: 'short' })}</time></li>)}</ol>
        {error.key === key && error.text && <ErrorState message={error.text}/>}
        <form className="message-form" onSubmit={send}><label htmlFor="group-content">{t('Сообщение')}</label><AutoTextarea id="group-content" value={content} onChange={event => setDraft({ key, text: event.target.value })} rows={3} required maxLength={2000} disabled={pending}/><div className="feature-actions"><span className="feature-muted">{content.length} / 2 000</span><button className="button button-primary" disabled={pending || !content.trim()}>{t(pending ? 'Отправляем…' : 'Отправить')}</button></div></form>
      </section>
      <aside className="panel group-management"><h2>{c('Участники')} · {data.group.members.length}</h2>
        {owner && <form onSubmit={event => { event.preventDefault(); void operation('', 'PATCH', { name: groupName.trim() }) }}><label>{c('Название группы')}<input required maxLength={100} value={groupName} onChange={event => setName({ key, value: event.target.value })}/></label><button className="button button-secondary" disabled={pending || !groupName.trim()}>{c('Переименовать')}</button></form>}
        <ul className="group-members">{data.group.members.map(item => <li key={item.userId}><Link to={`/profile/${item.userId}`}>{item.user.displayName}</Link>{item.userId === data.group.ownerId && <small>{c('Владелец')}</small>}{owner && item.userId !== user.id && <div className="group-member-actions"><button className="button button-secondary" disabled={pending} onClick={() => void operation('/owner', 'POST', { userId: item.userId })}>{c('Передать права')}</button><button className="button button-quiet" disabled={pending} onClick={() => void operation(`/members/${encodeURIComponent(item.userId)}`, 'DELETE')}>{c('Удалить участника')}</button></div>}</li>)}</ul>
        {owner && <div><label>{c('Найти участника')}<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={t('Введите минимум два символа.')}/></label>{people.loading ? <LoadingState/> : people.error ? <ErrorState message={people.error} onRetry={people.reload}/> : people.data && <ul className="group-members">{people.data.users.filter(person => !data.group.members.some(item => item.userId === person.id)).map(person => <li key={person.id}><span>{person.displayName}</span><button className="button button-secondary" disabled={pending} onClick={() => void operation('/members', 'POST', { userId: person.id })}>{c('Добавить')}</button></li>)}{!people.data.users.some(person => !data.group.members.some(item => item.userId === person.id)) && <li>{t('Участники не найдены. Попробуйте другое имя.')}</li>}</ul>}</div>}
        {owner && data.group.members.length > 1 && <p className="feature-muted">{c('Сначала передайте права владельца другому участнику.')}</p>}
        <button className="button button-secondary" disabled={pending || (owner && data.group.members.length > 1)} onClick={() => void operation('/leave', 'POST', undefined, true)}>{c('Выйти из группы')}</button>
      </aside>
    </div>}
  </div>
}
