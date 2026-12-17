import Avatar from '../shared/Avatar'
import { confirmAction } from '../shared/confirm'
import AutoTextarea from '../shared/AutoTextarea'
import './reference-account.css'
import './routes-messages.css'
import './group-chat.css'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { t, useLocale, getIntlLocale } from '../shared/i18n'
import { EmptyState, ErrorState, LoadingState } from '../shared/ui'
import { useRealtimeEvent } from '../features/realtime/useRealtimeEvent'
import { canKeepHistory, type HistoryAnchor } from '../features/realtime/history'
import { chatText as c } from '../features/realtime/copy'
import type { GroupHistory, GroupMessage } from '../features/realtime/types'

const unique = (items: GroupMessage[]) => [...new Map(items.map(item => [item.id, item])).values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
type State = { key: string; data?: GroupHistory; error: string; unavailable: boolean }

export default function GroupChatPage() {
  useLocale()
  const { groupId } = useParams()
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const key = `${user?.id ?? ''}:${groupId ?? ''}`
  const active = useRef(key)
  useLayoutEffect(() => { active.current = key }, [key])
  const endpoint = `/api/groups/${encodeURIComponent(groupId ?? '')}`
  const [state, setState] = useState<State>({ key: '', error: '', unavailable: false })
  const [revision, setRevision] = useState(0)
  const [draft, setDraft] = useState({ key: '', text: '' })
  const [busy, setBusy] = useState('')
  const [leaving, setLeaving] = useState('')
  const [error, setError] = useState({ key: '', text: '' })
  const log = useRef<HTMLOListElement>(null)
  const scrollJournal = useRef({ key: '', top: 0, height: 0, nearBottom: true, lastId: '' })
  const prepend = useRef<{ key: string; top: number; height: number } | null>(null)
  const sent = useRef('')
  const removalVersion = useRef(0)
  const historyAnchor = useRef<HistoryAnchor | undefined>(undefined)
  const current = state.key === key ? state : undefined
  const data = current?.data
  const content = draft.key === key ? draft.text : ''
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
    const requestRemovalVersion = removalVersion.current
    const requestAnchor = historyAnchor.current
    api<GroupHistory>(`${endpoint}/messages`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted || requestRemovalVersion !== removalVersion.current) return
      const continuous = canKeepHistory(key, requestAnchor, result.messages)
      historyAnchor.current = { key, latestId: result.messages.at(-1)?.id }
      setState(previous => {
        const previousData = previous.key === key ? previous.data : undefined
        return { key, error: '', unavailable: false,
          data: previousData && continuous ? { ...result, messages: unique([...previousData.messages, ...result.messages]), nextCursor: previousData.nextCursor } : result,
        }
      })
    }).catch((cause: unknown) => { if (!controller.signal.aborted && requestRemovalVersion === removalVersion.current) setState({ key, error: getErrorMessage(cause), unavailable: false }) })
    return () => controller.abort()
  }, [endpoint, key, groupId, user?.id, revision])
  useRealtimeEvent<GroupMessage>('group:message', message => {
    if (message.groupId !== groupId) return
    if (!data) { reload(); return }
    setState(previous => previous.key === key && previous.data ? { ...previous, data: { ...previous.data, messages: unique([...previous.data.messages, message]) } } : previous)
  })
  useRealtimeEvent<{ groupId: string }>('group:changed', event => { if (event.groupId === groupId) reload() })
  useRealtimeEvent<{ groupId: string }>('group:removed', event => {
    if (event.groupId === groupId) {
      removalVersion.current++
      historyAnchor.current = undefined
      setState({ key, error: '', unavailable: true })
    }
  })
  useRealtimeEvent('realtime:refresh', reload)

  async function send(event: FormEvent) {
    event.preventDefault()
    if (!content.trim() || pending) return
    const requestKey = key
    setBusy(key); setError({ key, text: '' })
    try {
      const result = await api<{ message: GroupMessage }>(`${endpoint}/messages`, { method: 'POST', body: JSON.stringify({ content: content.trim() }) })
      window.dispatchEvent(new Event('motoclub:conversations-changed'))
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
  const ownerTransferRequired=Boolean(data&&!data.group.communityId&&data.group.ownerId===user?.id&&(data.group._count?.members??data.group.members.length)>1)
  async function leave(){
    if(pending||!data||ownerTransferRequired)return
    const requestKey=key
    const message=data.group.communityId?'Выйти из чата клуба? Вы останетесь участником клуба и сможете вернуться.':'Выйти из группы?'
    if(!await confirmAction(c(message),{confirmLabel:c('Выйти из группы')}))return
    if(active.current!==requestKey)return
    setBusy(key);setLeaving(key);setError({key,text:''})
    try{await api(`${endpoint}/leave`,{method:'POST'});window.dispatchEvent(new Event('motoclub:conversations-changed'));if(active.current===requestKey)navigate('/messages')}
    catch(cause){if(active.current===requestKey)setError({key,text:getErrorMessage(cause)})}
    finally{setBusy(value=>value===requestKey?'':value);setLeaving(value=>value===requestKey?'':value)}
  }
  if (authLoading) return <LoadingState/>
  if (!user) return <EmptyState title={c('Групповой чат')} description={t('Войдите, чтобы прочитать сообщения.')} action={<Link className="button button-primary" to="/login">{t('Войти')}</Link>}/>
  if (current?.unavailable) return <EmptyState title={c('Группа недоступна')} description={c('Вы больше не участник этой группы.')} action={<Link to="/messages" className="button button-primary">{t('К сообщениям')}</Link>}/>
  return <div className="messages-feature mc-account-page mc-group-chat-page">
    <header className="mc-chat-header"><Link className="button button-quiet" to="/messages">← <span className="sr-only">{t('К сообщениям')}</span></Link><div className="mc-chat-identity"><Avatar name={data?.group.name ?? c('Группа')} url={data?.group.avatarUrl}/><h1 title={data?.group.name}>{data?.group.name ?? c('Группа')}</h1></div><div className="mc-chat-header-actions">{data && <Link className="button button-quiet" to={`/groups/${groupId}/settings`}>{c('Участники')} · {data.group.members.length}</Link>}{data&&<button type="button" className="button button-quiet" disabled={pending||ownerTransferRequired} aria-describedby={ownerTransferRequired?'group-leave-hint':undefined} onClick={()=>void leave()}>{c(leaving===key?'Выходим…':'Выйти из группы')}</button>}</div></header>
    {ownerTransferRequired&&<p id="group-leave-hint" className="mc-chat-leave-hint">{c('Сначала передайте права владельца другому участнику.')} <Link to={`/groups/${groupId}/settings`}>{c('Управление участниками')}</Link></p>}
    {data?.group.communityId&&<p className="mc-chat-leave-hint">{c('Вы останетесь участником клуба и сможете вернуться в чат со страницы клуба.')} <Link to={`/communities/${data.group.communityId}`}>{c('Открыть клуб')}</Link></p>}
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
        <form className="message-form" onSubmit={send}><label htmlFor="group-content">{t('Сообщение')}</label><AutoTextarea submitOnEnter id="group-content" value={content} onChange={event => setDraft({ key, text: event.target.value })} rows={1} required maxLength={2000} disabled={pending}/><div className="feature-actions"><span className="feature-muted">{content.length} / 2 000</span><button className="button button-primary" disabled={pending || !content.trim()}>{t(pending ? 'Отправляем…' : 'Отправить')}</button></div></form>
      </section>

    </div>}
  </div>
}
