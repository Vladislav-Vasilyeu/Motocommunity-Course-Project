import Avatar from '../shared/Avatar'
import AutoTextarea from '../shared/AutoTextarea'
import './reference-account.css'
import { t, useLocale, getIntlLocale } from '../shared/i18n'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import type { DirectMessage, MessageHistory } from '../shared/types'
import { EmptyState, ErrorState, LoadingState } from '../shared/ui'
import './routes-messages.css'
import './group-chat.css'
import { chatPrivacyText as privacyText } from '../features/messages/privacy-copy'
import { useRealtimeEvent } from '../features/realtime/useRealtimeEvent'
import { canKeepHistory, type HistoryAnchor } from '../features/realtime/history'

type HistoryState = { key: string; revision: number; userName: string; avatarUrl?: string | null; canSend: boolean; messages: DirectMessage[]; nextCursor: string | null; loading: boolean; error: string }
const emptyHistory = (key: string, revision = -1): HistoryState => ({ key, revision, userName: '', canSend: true, messages: [], nextCursor: null, loading: true, error: '' })
function uniqueMessages(items: DirectMessage[]) { return [...new Map(items.map((item) => [item.id, item])).values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) }

export default function DialogPage() {
  useLocale()
  const { userId } = useParams()
  const { user, loading: authLoading } = useAuth()
  const key = `${user?.id ?? ''}:${userId ?? ''}`
  const activeKey = useRef(key)
  const historyAnchor = useRef<HistoryAnchor | undefined>(undefined)
  useLayoutEffect(() => { activeKey.current = key }, [key])
  const [history, setHistory] = useState<HistoryState>(() => emptyHistory(''))
  const [revision, setRevision] = useState(0)
  const [draft, setDraft] = useState({ key: '', content: '' })
  const [sendingKey, setSendingKey] = useState('')
  const [olderKey, setOlderKey] = useState('')
  const [operationError, setOperationError] = useState({ key: '', message: '' })
  const endpoint = userId ? `/api/dialogs/${encodeURIComponent(userId)}/messages` : ''
  const valid = Boolean(user && userId && userId !== user.id)
  useRealtimeEvent<DirectMessage>('direct:message', message => {
    if (!user || !userId || !((message.senderId === user.id && message.recipientId === userId) || (message.senderId === userId && message.recipientId === user.id))) return
    if (history.key !== key || history.loading || history.revision !== revision) { setRevision(value => value + 1); return }
    setHistory(previous => previous.key === key && !previous.loading ? { ...previous, messages: uniqueMessages([...previous.messages, message]) } : previous)
  })
  useRealtimeEvent('realtime:refresh', () => { setRevision(value => value + 1) })

  useEffect(() => {
    if (!valid) return
    const controller = new AbortController()
    const requestAnchor = historyAnchor.current
    api<MessageHistory>(endpoint, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        const continuous = canKeepHistory(key, requestAnchor, data.messages)
        historyAnchor.current = { key, latestId: data.messages.at(-1)?.id }
        setHistory(previous => {
          const keep = previous.key === key && continuous
          return { key, revision, userName: data.user.displayName, avatarUrl: data.user.profile?.avatarUrl, canSend: data.canSend !== false,
            messages: keep ? uniqueMessages([...previous.messages, ...data.messages]) : data.messages,
            nextCursor: keep ? previous.nextCursor : data.nextCursor, loading: false, error: '' }
        })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        historyAnchor.current = undefined
        setHistory({ ...emptyHistory(key, revision), loading: false, error: getErrorMessage(error) })
      })
    return () => controller.abort()
  }, [endpoint, key, revision, valid])

  const current = history.key === key ? history : emptyHistory(key, revision)
  const content = draft.key === key ? draft.content : ''
  const sending = sendingKey === key
  const loadingOlder = olderKey === key

  async function loadOlder() {
    if (!current.nextCursor || loadingOlder) return
    const requestKey = key
    setOlderKey(requestKey); setOperationError({ key, message: '' })
    try {
      const data = await api<MessageHistory>(`${endpoint}?cursor=${encodeURIComponent(current.nextCursor)}`)
      if (activeKey.current === requestKey) {
        const element = log.current
        if(element) prepend.current = {key,top:element.scrollTop,height:element.scrollHeight}
        setHistory((previous) => previous.key === requestKey ? { ...previous, messages: uniqueMessages([...data.messages, ...previous.messages]), nextCursor: data.nextCursor } : previous)
      }
    } catch (error) { if (activeKey.current === requestKey) setOperationError({ key: requestKey, message: getErrorMessage(error) }) }
    finally { setOlderKey((previous) => previous === requestKey ? '' : previous) }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = content.trim()
    if (!message || sending || !valid || !current.canSend) return
    const requestKey = key
    setSendingKey(key); setOperationError({ key, message: '' })
    try {
      const result = await api<{ message: DirectMessage }>(endpoint, { method: 'POST', body: JSON.stringify({ content: message }) })
      window.dispatchEvent(new Event('motoclub:conversations-changed'))
      if (activeKey.current === requestKey) {
        sent.current = key
        setHistory((previous) => previous.key === requestKey ? { ...previous, messages: uniqueMessages([...previous.messages, result.message]) } : previous)
        setDraft({ key, content: '' })
      }
    } catch (error) { if (activeKey.current === requestKey) setOperationError({ key: requestKey, message: getErrorMessage(error) }) }
    finally { setSendingKey((previous) => previous === requestKey ? '' : previous) }
  }

  const log = useRef<HTMLOListElement>(null)
  const journal = useRef({ key: '', top: 0, nearBottom: true, lastId: '' })
  const prepend = useRef<{key:string;top:number;height:number}|null>(null)
  const sent = useRef('')
  useLayoutEffect(() => {
    const element = log.current
    if(!element || current.loading) return
    const previous = journal.current
    const last = current.messages.at(-1)
    const anchor = prepend.current
    if(previous.key !== key) element.scrollTop = element.scrollHeight
    else if(anchor?.key === key) element.scrollTop = anchor.top + element.scrollHeight - anchor.height
    else if(sent.current === key || (last?.id !== previous.lastId && (previous.nearBottom || last?.senderId === user?.id))) element.scrollTop = element.scrollHeight
    else element.scrollTop = previous.top
    prepend.current = null; sent.current = ''
    journal.current = {key,top:element.scrollTop,nearBottom:element.scrollHeight-element.clientHeight-element.scrollTop <= 80,lastId:last?.id ?? ''}
  },[current.messages,current.loading,key,user?.id])
  if (authLoading) return <LoadingState/>
  if (!user) return <EmptyState title={t("Личный диалог")} description={t("Войдите, чтобы прочитать сообщения.")} action={<Link to="/login" className="button button-primary">{t("Войти")}</Link>}/>
  if (!valid) return <EmptyState title={t("Выберите собеседника")} description={t("Откройте диалог с другим участником сообщества.")} action={<Link to="/messages" className="button button-primary">{t("К сообщениям")}</Link>}/>
  return <div className="messages-feature mc-account-page mc-dialog-page"><header className="mc-chat-header"><Link className="button button-quiet" to="/messages">← <span className="sr-only">{t('К сообщениям')}</span></Link><div className="mc-chat-identity"><Avatar name={current.userName || t('Сообщения')} url={current.avatarUrl}/><h1 title={current.userName}>{current.userName || t('Сообщения')}</h1></div><div className="mc-chat-header-actions"><Link className="button button-quiet" to={`/users/${userId}`}>{t('Профиль')}</Link></div></header>
    <div className="mc-messenger mc-messenger-active">
    {current.loading ? <LoadingState/> : current.error ? <ErrorState message={current.error} onRetry={() => setRevision((value) => value + 1)}/> : <section className="panel conversation-panel">
      {current.nextCursor && <button className="button button-secondary older-messages" disabled={loadingOlder} onClick={() => void loadOlder()}>{loadingOlder ? t("Загружаем…") : t("Загрузить более ранние сообщения")}</button>}
      {!current.messages.length && <EmptyState title={t("Начните разговор")} description={t("Первое сообщение появится здесь после отправки.")}/>}
      <ol ref={log} style={{overflowAnchor:'none'}} onScroll={event => {const element=event.currentTarget;journal.current={...journal.current,key,top:element.scrollTop,nearBottom:element.scrollHeight-element.clientHeight-element.scrollTop <= 80}}} className="conversation-log" aria-label={t("История сообщений")} aria-live="polite" aria-relevant="additions">{current.messages.map((message) => <li key={message.id} className={`message-bubble ${message.senderId === user.id ? 'message-own' : ''}`}><span className="sr-only">{message.senderId === user.id ? t("Вы") : current.userName}: </span><p>{message.content}</p><time dateTime={message.createdAt}>{new Intl.DateTimeFormat(getIntlLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(message.createdAt))}</time></li>)}</ol>
      {operationError.key === key && operationError.message && <ErrorState message={operationError.message}/>}
      {!current.canSend && <div className="mc-contact-restriction" role="status"><p>{privacyText("Собеседник ограничил новые сообщения. Добавьте его в друзья, чтобы начать разговор.")}</p><Link className="button button-secondary" to="/friends">{t("Друзья")}</Link></div>}<form className="message-form" onSubmit={send}><label htmlFor="message-content">{t("Сообщение")}</label><AutoTextarea submitOnEnter id="message-content" maxLength={2000} required value={content} disabled={sending || !current.canSend} onChange={(event) => setDraft({ key, content: event.target.value })} placeholder={t("Напишите участнику…")} rows={1}/><div className="feature-actions"><span className="feature-muted">{content.length} / 2 000</span><button className="button button-primary" disabled={sending || !content.trim() || !current.canSend}>{sending ? t("Отправляем…") : t("Отправить")}</button></div></form>
    </section>}
    </div>
  </div>
}
