import { confirmAction } from '../../shared/confirm'
import AutoTextarea from '../../shared/AutoTextarea'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useRealtimeEvent } from '../realtime/useRealtimeEvent'
import { api, getErrorMessage } from '../../shared/api'
import { getIntlLocale, useLocale } from '../../shared/i18n'
import Icon from '../../shared/Icon'
import Avatar from '../../shared/Avatar'
import { noticeText as c, noticeTitles } from './copy'
import './notifications.css'

type Notice = { id: string; type: string; actor: { id: string; displayName: string } | null; groupId: string | null; communityId: string | null; preview: string; link: string; createdAt: string; readAt: string | null }
type Notices = { notifications: Notice[]; unreadCount: number }
const title = (notice: Notice) => c(noticeTitles[notice.type] ?? 'Новое событие')

function Toast({ notice, dismiss, mark }: { notice: Notice; dismiss: () => void; mark: () => void }) {
  const { user } = useAuth()
  const alive = useRef(true)
  const surface = useRef<HTMLElement>(null)
  const request = useRef<AbortController | null>(null)
  useLayoutEffect(() => { alive.current = true; return () => { alive.current = false; request.current?.abort() } }, [])
  const [hover, setHover] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const [focus, setFocus] = useState(false)
  const [reply, setReply] = useState(false)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const remaining = useRef(8000)
  useLayoutEffect(() => { setFocus(Boolean(surface.current?.contains(document.activeElement))) }, [reply, pending, success])
  useEffect(() => {
    const changed = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', changed)
    return () => document.removeEventListener('visibilitychange', changed)
  }, [])
  const paused = hover || focus || reply || Boolean(draft) || pending || hidden
  useEffect(() => {
    if (paused) return
    const start = Date.now()
    const timer = window.setTimeout(dismiss, remaining.current)
    return () => { window.clearTimeout(timer); remaining.current = Math.max(0, remaining.current - (Date.now() - start)) }
  }, [paused, dismiss])
  const canReply = (notice.type === 'NEW_MESSAGE' && notice.actor && notice.actor.id !== user?.id) || (notice.type === 'GROUP_MESSAGE' && notice.groupId)
  async function send(event: FormEvent) {
    event.preventDefault()
    if (!canReply || !user || pending || !draft.trim() || !alive.current) return
    setPending(true); setError('')
    const controller = new AbortController(); request.current = controller
    const endpoint = notice.type === 'GROUP_MESSAGE' ? `/api/groups/${encodeURIComponent(notice.groupId!)}/messages` : `/api/dialogs/${encodeURIComponent(notice.actor!.id)}/messages`
    try {
      await api(endpoint, { method: 'POST', body: JSON.stringify({ content: draft.trim() }), signal: controller.signal })
      if (!alive.current) return
      setSuccess(true); setReply(false); setDraft(''); remaining.current = 4000; mark()
    } catch (cause) { if (alive.current && !controller.signal.aborted) setError(getErrorMessage(cause)) }
    finally { if (alive.current) setPending(false) }
  }
  return <article ref={surface} className="mc-notice-toast" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocusCapture={() => setFocus(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false) }}>
    <button className="mc-notice-close" aria-label={c('Закрыть')} onClick={dismiss}>×</button>
    <div className="mc-notice-announcement" role="status"><strong>{title(notice)}</strong><p className="mc-notice-actor">{notice.actor?.displayName}</p>{notice.preview && <p className="mc-notice-preview">{notice.preview}</p>}</div>
    <div className="mc-notice-actions"><Link to={notice.link} onClick={() => { mark(); dismiss() }}>{c('Открыть')}</Link>{canReply && !reply && !success && <button onClick={() => setReply(true)}>{c('Ответить')}</button>}</div>
    {reply && <form onSubmit={send}><label htmlFor={`notice-reply-${notice.id}`}>{notice.type === 'GROUP_MESSAGE' ? c('Ответ в группу') : `${c('Ответ')} · ${notice.actor?.displayName ?? ''}`}</label><AutoTextarea submitOnEnter autoFocus id={`notice-reply-${notice.id}`} rows={2} maxLength={2000} required disabled={pending} value={draft} onChange={event => setDraft(event.target.value)}/><div className="mc-notice-actions"><button type="submit" disabled={pending || !draft.trim()}>{c(pending ? 'Отправляем…' : 'Отправить')}</button><button type="button" disabled={pending} onClick={() => { setReply(false); setDraft(''); setError(''); remaining.current = 8000 }}>{c('Отмена')}</button></div></form>}
    {error && <p role="alert" className="form-error">{error}</p>}{success && <p role="status">{c('Ответ отправлен')}</p>}
  </article>
}

/** Mounted with the authenticated account ID as key: no drafts or notices cross accounts. */
export default function NotificationCenter() {
  useLocale()
  const location = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [revision, setRevision] = useState(0)
  const [noticeLimit, setNoticeLimit] = useState(50)
  const [data, setData] = useState<Notices>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [toasts, setToasts] = useState<Notice[]>([])
  const seen = useRef<Set<string> | null>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  const bell = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const alive = useRef(true)
  const mutations = useRef(new Set<AbortController>())
  const reload = () => setRevision(value => value + 1)
  useLayoutEffect(() => { alive.current = true; return () => { alive.current = false; mutations.current.forEach(controller => controller.abort()) } }, [])
  useRealtimeEvent('notification', reload)
  useRealtimeEvent('realtime:refresh', reload)
  useRealtimeEvent<{ groupId: string }>('group:removed', event => {
    setToasts(previous => previous.filter(notice => notice.groupId !== event.groupId)); reload()
  })
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    api<Notices>('/api/notifications', { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return
      if (seen.current) {
        const fresh = result.notifications.filter(notice => !seen.current!.has(notice.id) && !notice.readAt).reverse()
        if (fresh.length) setToasts(previous => [...previous, ...fresh])
      }
      seen.current = new Set([...(seen.current ?? []), ...result.notifications.map(notice => notice.id)])
      setData(result); setError('')
    }).catch(cause => { if (!controller.signal.aborted) setError(getErrorMessage(cause)) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [revision])
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (params.get('notifications') !== '1') return
    setOpen(true); params.delete('notifications')
    navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, { replace: true })
  }, [location, navigate])
  useEffect(() => {
    if (!open) return
    panel.current?.focus()
    function outside(event: PointerEvent) { if (!document.querySelector('dialog[open]') && !wrapper.current?.contains(event.target as Node)) setOpen(false) }
    function keyboard(event: KeyboardEvent) { if (!document.querySelector('dialog[open]') && event.key === 'Escape') { event.preventDefault(); setOpen(false); bell.current?.focus() } }
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', keyboard)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', keyboard) }
  }, [open])
  async function mark(id?: string) {
    if (busy || !alive.current) return
    setBusy(true)
    const controller = new AbortController(); mutations.current.add(controller)
    try {
      await api(id ? `/api/notifications/${encodeURIComponent(id)}/read` : '/api/notifications/read-all', { method: 'PATCH', signal: controller.signal })
      if (alive.current) reload()
    } catch (cause) { if (alive.current && !controller.signal.aborted) setError(getErrorMessage(cause)) }
    finally { mutations.current.delete(controller); if (alive.current) setBusy(false) }
  }
  async function clear() {
    if (busy || !data?.notifications.length || !await confirmAction(c('Очистить историю уведомлений? Сообщения и заявки останутся.'), { confirmLabel: c('Очистить'), danger: true })) return
    if (!alive.current) return
    setBusy(true); setError('')
    const controller = new AbortController(); mutations.current.add(controller)
    try {
      await api('/api/notifications', { method:'DELETE', signal:controller.signal })
      if (alive.current) { setToasts([]); reload() }
    } catch (cause) { if (alive.current && !controller.signal.aborted) setError(getErrorMessage(cause)) }
    finally { mutations.current.delete(controller); if (alive.current) setBusy(false) }
  }
  return <div className="mc-notice-center" ref={wrapper}>
    <button ref={bell} className="mc-header-control" aria-label={c('Уведомления')} aria-expanded={open} aria-controls="notification-panel" onClick={() => setOpen(value => !value)}><Icon name="bell"/>{Boolean(data?.unreadCount) && <span className="count-badge">{data!.unreadCount > 99 ? '99+' : data!.unreadCount}</span>}</button>
    {open && <section ref={panel} tabIndex={-1} id="notification-panel" className="mc-notice-panel" aria-label={c('Уведомления')}><div className="mc-notice-heading"><h2>{c('Уведомления')}</h2><button className="mc-notice-read-all" disabled={busy || !data?.unreadCount} onClick={() => void mark()}>{c('Прочитать все')}</button><button className="mc-notice-clear" title={c('Очистить')} aria-label={c('Очистить')} disabled={busy || !data?.notifications.length} onClick={() => void clear()}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg></button><button className="mc-notice-close" aria-label={c('Закрыть')} onClick={() => { setOpen(false); bell.current?.focus() }}>×</button></div>
      {loading && <p role="status">{c('Загружаем…')}</p>}{error && <div role="alert"><p>{error}</p><button onClick={reload}>{c('Повторить')}</button></div>}
      {!loading && !error && !data?.notifications.length && <p>{c('Пока нет уведомлений')}</p>}
      <ul>{data?.notifications.slice(0, noticeLimit).map(notice => <li key={notice.id} className={notice.readAt ? '' : 'mc-notice-unread'}><Link to={notice.link} onClick={() => { void mark(notice.id); setOpen(false) }}>
        {notice.actor ? <Avatar name={notice.actor.displayName} className="mc-notice-avatar"/> : <span className="mc-notice-avatar mc-notice-system" aria-hidden="true"><Icon name="bell" size={18}/></span>}
        <span className="mc-notice-copy"><span className="mc-notice-item-heading"><strong>{title(notice)}</strong><time dateTime={notice.createdAt}>{new Date(notice.createdAt).toLocaleString(getIntlLocale(), { dateStyle: 'short', timeStyle: 'short' })}</time></span>{notice.actor && <span className="mc-notice-actor">{notice.actor.displayName}</span>}{notice.preview && <span className="mc-notice-preview">{notice.preview}</span>}</span>
      </Link>{!notice.readAt && <button className="mc-notice-mark" disabled={busy} title={c('Отметить прочитанным')} aria-label={c('Отметить прочитанным')} onClick={() => void mark(notice.id)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg></button>}</li>)}</ul>
      {Boolean(data && data.notifications.length > noticeLimit) && <button onClick={() => setNoticeLimit(value => value + 50)}>{c('Показать ещё')}</button>}
    </section>}
    {createPortal(<div className="mc-notice-toasts" role="region" aria-label={c('Уведомления')}>{toasts.slice(0, 3).map(notice => <Toast key={notice.id} notice={notice} dismiss={() => setToasts(previous => previous.filter(item => item.id !== notice.id))} mark={() => void mark(notice.id)}/>)}</div>, document.body)}
  </div>
}
