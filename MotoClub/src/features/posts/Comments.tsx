import { confirmAction } from '../../shared/confirm'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, getErrorMessage } from '../../shared/api'
import { formatDate } from '../../shared/i18n'
import AutoTextarea from '../../shared/AutoTextarea'
import Avatar from '../../shared/Avatar'
import { useAuth } from '../auth/AuthProvider'
import CommentActions from './CommentActions'
import { p } from './copy'
import type { Comment, RichPost } from './types'

export default function Comments({ post, onCountChange }: { post: RichPost; onCountChange: (delta: number) => void }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [rows, setRows] = useState<Comment[]>([])
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<Comment | null>(null)
  const [replying, setReplying] = useState<Comment | null>(null)
  const [content, setContent] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  const requestId = useRef(0)
  const loadedThrough = useRef(0)
  // Locally submitted comments may be newer than the currently loaded pages.
  const pending = useRef(new Map<string, Comment>())
  const load = useCallback(async (refresh = true) => {
    const current = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const firstPage = refresh ? 1 : Math.min(loadedThrough.current + 1, page)
      const pages = await Promise.all(Array.from({ length: page - firstPage + 1 }, (_, index) => api<{ comments: Comment[]; hasMore: boolean }>(`/api/posts/${post.id}/comments?page=${firstPage + index}`)))
      if (current !== requestId.current) return
      loadedThrough.current = page
      setRows(previous => {
        const merged = new Map((firstPage === 1 ? [] : previous).map(row => [row.id, row]))
        for (const row of pages.flatMap(result => result.comments)) { merged.set(row.id, row); pending.current.delete(row.id) }
        for (const [id, row] of pending.current) merged.set(id, row)
        return [...merged.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      })
      setMore(pages[pages.length - 1].hasMore)
    } catch (err) { if (current === requestId.current) setError(getErrorMessage(err)) }
    finally { if (current === requestId.current) setLoading(false) }
  }, [post.id, page])
  useEffect(() => { void load(false); return () => { requestId.current++ } }, [load])
  function focusEditor() {
    requestAnimationFrame(() => {
      field.current?.focus({ preventScroll: true })
      field.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  }
  function cancel() { setEditing(null); setReplying(null); setContent('') }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const { comment } = await api<{ comment: Comment }>(`/api/posts/${post.id}/comments${editing ? `/${editing.id}` : ''}`, {
        method: editing ? 'PATCH' : 'POST', body: JSON.stringify({ content, ...(!editing && replying ? { parentId: replying.id } : {}) }),
      })
      if (!editing) { pending.current.set(comment.id, comment); onCountChange(1) }
      else if (pending.current.has(comment.id)) pending.current.set(comment.id, comment)
      setRows(items => editing ? items.map(row => row.id === comment.id ? comment : row) : [...items.filter(row => row.id !== comment.id), comment])
      cancel()
      await load()
    } catch (err) { setError(getErrorMessage(err)) }
    finally { setBusy(false) }
  }
  async function remove(row: Comment) {
    if (!await confirmAction(p('Удалить комментарий?'), { danger:true, confirmLabel:p('Удалить') })) return
    setBusy(true); setError('')
    try {
      await api(`/api/posts/${post.id}/comments/${row.id}`, { method: 'DELETE' })
      pending.current.delete(row.id)
      if (editing?.id === row.id || replying?.id === row.id) cancel()
      onCountChange(-1)
      await load()
    } catch (err) { setError(getErrorMessage(err)) }
    finally { setBusy(false) }
  }
  const byParent = new Map<string | null, Comment[]>()
  const ids = new Set(rows.map(row => row.id))
  for (const row of rows) {
    const parent = row.parentId && ids.has(row.parentId) ? row.parentId : null
    byParent.set(parent, [...(byParent.get(parent) ?? []), row])
  }
  function renderThread(parent: string | null, depth = 0): ReactNode {
    return (byParent.get(parent) ?? []).map(row => <div className="mc-comment-thread" key={row.id}>
      <article id={`comment-${row.id}`} className="mc-comment" style={{ '--comment-depth': Math.min(depth, 3) } as CSSProperties}>
        {row.author.id ? <Link className="mc-comment-avatar" to={`/users/${row.author.id}`} aria-label={row.author.displayName}><Avatar name={row.author.displayName} url={row.author.profile?.avatarUrl}/></Link> : <span className="mc-comment-avatar"><Avatar name={p('Служебная учётная запись')}/></span>}
        <div className="mc-comment-body">
          <div className="mc-comment-heading">
            <div className="mc-comment-byline">{row.author.id ? <Link to={`/users/${row.author.id}`}><strong>{row.author.displayName}</strong></Link> : <strong>{p('Служебная учётная запись')}</strong>}<time dateTime={row.createdAt}>{formatDate(row.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</time></div>
            {!row.deletedAt && user && <CommentActions disabled={busy || loading}
              onEdit={user.id === row.authorId ? () => { setEditing(row); setReplying(null); setContent(row.content); focusEditor() } : undefined}
              onDelete={user.id === row.authorId ? () => void remove(row) : undefined}
              onReport={user.id !== row.authorId ? () => navigate(`/reports?${new URLSearchParams({ targetType: 'COMMENT', targetId: row.id })}`) : undefined}/>}
          </div>
          <p className={row.deletedAt ? 'mc-comment-deleted' : undefined}>{row.deletedAt ? p('Комментарий удалён') : row.content}</p>
          {!row.deletedAt && user && depth < 10 && <button className="button button-quiet mc-comment-reply" type="button" disabled={busy || loading} onClick={() => { setReplying(row); setEditing(null); focusEditor() }}>{p('Ответить')}</button>}
        </div>
      </article>
      {renderThread(row.id, depth + 1)}
    </div>)
  }
  return <section className="mc-comments" aria-label={p('Комментарии')}>
    <h3>{p('Комментарии')}</h3>
    {error && <p role="alert">{error} <button className="button button-quiet" onClick={() => void load()}>{p('Повторить')}</button></p>}
    {renderThread(null)}
    {loading && <p role="status">{p('Загрузка комментариев…')}</p>}
    {!loading && !rows.length && <p>{p('Пока нет комментариев')}</p>}
    {more && <button className="button button-quiet" disabled={loading || busy} onClick={() => setPage(value => value + 1)}>{p('Ещё')}</button>}
    {user ? <form className="mc-comment-form" onSubmit={submit}>
      {(replying || editing) && <div className="mc-comment-context" role="status"><span>{editing ? p('Редактировать комментарий') : `${p('Ответ для')} ${replying?.author.displayName}`}</span><button type="button" className="button button-quiet" disabled={busy} onClick={cancel}>{p('Отмена')}</button></div>}
      <label>{p(editing ? 'Комментарий' : replying ? 'Ваш ответ' : 'Комментарий')}<AutoTextarea ref={field} submitOnEnter rows={2} name="content" required maxLength={2000} value={content} disabled={busy} onChange={event => setContent(event.target.value)}/></label>
      <div className="card-actions"><button className="button button-primary" disabled={busy || !content.trim()}>{p(editing ? 'Сохранить' : 'Отправить')}</button></div>
    </form> : <Link to="/login">{p('Войти')}</Link>}
  </section>
}
