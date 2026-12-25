import { editCopy, isPostEditable } from '../features/posts/editPolicy'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import PostEditor from '../features/posts/PostEditor'
import type { RichPost } from '../features/posts/types'
import { p } from '../features/posts/copy'
import { api, getErrorMessage } from '../shared/api'
import { useLocale } from '../shared/i18n'
import { ErrorState, LoadingState, PageTitle } from '../shared/ui'
import '../features/posts/posts.css'

export default function PostEditorPage() {
  useLocale()
  const { id } = useParams()
  const [params] = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const communityId = id ? undefined : params.get('communityId') || undefined
  const authorId = params.get('authorId')
  const [post, setPost] = useState<RichPost | null>(null)
  const [loadedExpired, setLoadedExpired] = useState(false)
  const [loading, setLoading] = useState(Boolean(id))
  const [error, setError] = useState('')
  const requestId = useRef(0)
  const load = useCallback(async () => {
    if (!id) { setLoading(false); setPost(null); return }
    const current = ++requestId.current
    setLoading(true); setError(''); setPost(null)
    try {
      const data = await api<{ post: RichPost }>(`/api/posts/${id}`)
      if (current === requestId.current) { setPost(data.post); setLoadedExpired(!isPostEditable(data.post)) }
    } catch (err) { if (current === requestId.current) setError(getErrorMessage(err)) }
    finally { if (current === requestId.current) setLoading(false) }
  }, [id, user?.id])
  useEffect(() => { void load(); return () => { requestId.current++ } }, [load])
  const back = id ? `/posts/${id}` : communityId ? `/communities/${encodeURIComponent(communityId)}` : authorId === user?.id ? '/profile' : '/'
  return <>
    <PageTitle eyebrow="MOTO CLUB" title={p(id ? 'Изменить публикацию' : 'Новая публикация')} description="" action={<Link to={back} className="button button-quiet">{p('Назад')}</Link>}/>
    {authLoading || loading ? <LoadingState/> : !user ? <p className="callout">{p('Войдите, чтобы опубликовать запись.')} <Link to="/login">{p('Войти')}</Link></p>
      : error ? <ErrorState message={error} onRetry={load}/>
      : id && post?.authorId !== user.id ? <ErrorState message={p('Редактирование доступно только автору публикации.')}/>
      : id && post && loadedExpired ? <ErrorState message={editCopy('expired')}/>
      : <section className="panel mc-editor-page">
        {(post?.community || communityId) && <p className="mc-editor-context"><Link to={`/communities/${encodeURIComponent(post?.communityId || communityId!)}`}>{post?.community?.name || p('Публикация в сообществе')}</Link></p>}
        {!id && authorId === user.id && <p className="mc-editor-context">{p('Публикация в профиле')}</p>}
        <PostEditor key={id || communityId || 'new'} post={post ?? undefined} communityId={communityId} onSaved={saved => navigate(`/posts/${saved.id}`, { replace: true })} onCancel={() => navigate(back)}/>
      </section>}
  </>
}
