import AutoTextarea from '../../shared/AutoTextarea'
import { useState, useEffect, useCallback, useRef, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, getErrorMessage } from '../../shared/api'
import { formatDate, getIntlLocale, useLocale } from '../../shared/i18n'
import { useAuth } from '../auth/AuthProvider'
import ReportButton from '../reports/ReportButton'
import { MediaGallery } from '../media/MediaUploader'
import PostEditor from './PostEditor'
import CommentActions from './CommentActions'
import { p } from './copy'
import type { RichPost, Comment } from './types'
import PostIcon from './PostIcon'
import Avatar from '../../shared/Avatar'
import './posts.css'

function Comments({post,onCountChange}:{post:RichPost;onCountChange:(delta:number)=>void}) {
  const {user}=useAuth()
  const [rows,setRows]=useState<Comment[]>([]),[page,setPage]=useState(1),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[editing,setEditing]=useState<Comment|null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const load=useCallback(async()=>{setLoading(true);setError('');try{const data=await api<{comments:Comment[];hasMore:boolean}>(`/api/posts/${post.id}/comments?page=${page}`);setRows(prev=>page===1?data.comments:[...prev,...data.comments.filter(item=>!prev.some(old=>old.id===item.id))]);setMore(data.hasMore)}catch(err){setError(getErrorMessage(err))}finally{setLoading(false)}},[post.id,page])
  useEffect(()=>{void load()},[load])
  useEffect(() => {
    if (!editing) return
    const field = formRef.current?.querySelector<HTMLTextAreaElement>('textarea')
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [editing])
  async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=event.currentTarget;setBusy(true);setError('');try{const result=await api<{comment:Comment}>(`/api/posts/${post.id}/comments${editing?`/${editing.id}`:''}`,{method:editing?'PATCH':'POST',body:JSON.stringify({content:new FormData(form).get('content')})});setRows(prev=>editing?prev.map(row=>row.id===editing.id?result.comment:row):[...prev,result.comment]);if(!editing)onCountChange(1);setEditing(null);form.reset()}catch(err){setError(getErrorMessage(err))}finally{setBusy(false)}}
  async function remove(row: Comment) {
    if (!confirm(p('Удалить комментарий?'))) return
    setBusy(true)
    setError('')
    try {
      await api(`/api/posts/${post.id}/comments/${row.id}`, { method: 'DELETE' })
      setRows(items => items.filter(item => item.id !== row.id))
      setEditing(current => current?.id === row.id ? null : current)
      onCountChange(-1)
    } catch (err) { setError(getErrorMessage(err)) }
    finally { setBusy(false) }
  }
  return <section className="mc-comments" aria-label={p('Комментарии')}>
    <h3>{p('Комментарии')}</h3>
    {error&&<p role="alert">{error} <button className="button button-quiet" onClick={()=>void load()}>{p('Ещё')}</button></p>}
    {rows.map(row=><article className="mc-comment" key={row.id}>
      <div className="mc-comment-heading">
        <div className="mc-comment-byline"><Link to={`/users/${row.author.id}`}><strong>{row.author.displayName}</strong></Link><small> · {formatDate(row.createdAt,{dateStyle:'medium',timeStyle:'short'})}</small></div>
        {user&&(user.id===row.authorId||post.canModerate)&&<CommentActions disabled={busy}
          onEdit={user.id===row.authorId ? ()=>setEditing(row) : undefined}
          onDelete={()=>void remove(row)}/>}
      </div>
      <p>{row.content}</p>
    </article>)}
    {loading&&<p aria-live="polite">…</p>}
    {!loading&&!rows.length&&<p>{p('Пока нет комментариев')}</p>}
    {more&&<button className="button button-quiet" disabled={loading} onClick={()=>setPage(value=>value+1)}>{p('Ещё')}</button>}
    {user?<form ref={formRef} className="mc-comment-form" key={editing?.id??'new'} onSubmit={submit}>
      <label>{p('Комментарий')}<AutoTextarea name="content" required maxLength={2000} defaultValue={editing?.content}/></label>
      <div className="card-actions"><button className="button button-primary" disabled={busy}>{p(editing?'Сохранить':'Отправить')}</button>{editing&&<button type="button" className="button button-quiet" disabled={busy} onClick={()=>setEditing(null)}>{p('Отмена')}</button>}</div>
    </form>:<Link to="/login">{p('Войти')}</Link>}
  </section>
}
export default function PostCard({post,onChange,onDelete,expanded=false}:{post:RichPost;onChange:(post:RichPost)=>void;onDelete:(id:string)=>void;expanded?:boolean}) {
  useLocale();const {user}=useAuth();const [editing,setEditing]=useState(false),[comments,setComments]=useState(expanded),[busy,setBusy]=useState(false),[error,setError]=useState('')
  async function action(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(err){setError(getErrorMessage(err))}finally{setBusy(false)}}
  const visibility = p(post.visibility==='PRIVATE'?'Только я':post.visibility==='FRIENDS'?'Для друзей':'Для всех')
  return <article className="post-card panel mc-post-card" aria-busy={busy}>
    <header className="mc-post-header">
      <Link className="mc-post-person" to={`/users/${post.author.id}`}>
        <Avatar name={post.author.displayName} url={(user?.id === post.author.id ? user : post.author).profile?.avatarUrl}/>
        <strong>{post.author.displayName}</strong>
      </Link>
      <span className="mc-post-visibility" title={visibility}><PostIcon name={post.visibility==='PRIVATE'?'lock':post.visibility==='FRIENDS'?'users':'globe'}/><span>{visibility}</span></span>
    </header>
    <div className="mc-post-byline">
      <Link to={`/posts/${post.id}`} aria-label={p('Открыть публикацию')}><time dateTime={post.createdAt}>{formatDate(post.createdAt,{dateStyle:'medium',timeStyle:'short'})}</time></Link>
      {post.community&&<Link to={`/communities/${post.community.id}`}>{post.community.name}</Link>}
    </div>
    {editing?<PostEditor post={post} onSaved={next=>{onChange(next);setEditing(false)}} onCancel={()=>setEditing(false)}/>:<>
      <p className="post-text mc-post-text">{post.content}</p>
      <MediaGallery items={post.media??[]}/>
    </>}
    <div className="mc-post-actionbar">
      <div className="mc-post-reactions" role="group" aria-label={p('Реакции')}>
        {(['LIKE','DISLIKE'] as const).map(kind=>{
          const label=p(kind==='LIKE'?'Лайк':'Дизлайк')
          const count=kind==='LIKE' ? post.reactionCounts.likes : post.reactionCounts.dislikes
          return <button key={kind} type="button" data-reaction={kind} aria-label={`${label}: ${count.toLocaleString(getIntlLocale())}`} title={label} aria-pressed={post.myReaction===kind} disabled={!user||busy} onClick={()=>void action(async()=>{
            const result=await api<{post:RichPost}>(`/api/posts/${post.id}/reaction`,{method:'PUT',body:JSON.stringify({kind:post.myReaction===kind?null:kind})});onChange(result.post)
          })}><PostIcon name={kind}/><span>{new Intl.NumberFormat(getIntlLocale(), {notation:'compact',maximumFractionDigits:1}).format(count)}</span></button>
        })}
      </div>
      <button type="button" className="mc-post-comments-button" aria-label={`${p('Комментарии')}: ${post._count?.comments??0}`} aria-expanded={comments} onClick={()=>setComments(value=>!value)}><PostIcon name="message"/><span>{p('Комментарии')}</span><span>{post._count?.comments??0}</span></button>
      <button type="button" className="mc-post-save" aria-label={p(post.isSaved?'Сохранено':'Сохранить')} title={p(post.isSaved?'Сохранено':'Сохранить')} aria-pressed={post.isSaved} disabled={!user||busy} onClick={()=>void action(async()=>{
        await api(`/api/posts/${post.id}/saved`,{method:post.isSaved?'DELETE':'PUT'});onChange({...post,isSaved:!post.isSaved})
      })}><PostIcon name="bookmark"/></button>
    </div>
    {user&&<div className="mc-post-management">
      {user.id===post.author.id&&<button type="button" className="button button-quiet" onClick={()=>setEditing(true)}>{p('Редактировать')}</button>}
      {(user.id===post.author.id||post.canModerate)&&<button type="button" className="button button-danger-quiet" disabled={busy} onClick={()=>{if(confirm(p('Удалить публикацию?')))void action(async()=>{await api(`/api/posts/${post.id}`,{method:'DELETE'});onDelete(post.id)})}}>{p('Удалить')}</button>}
      {user.id!==post.author.id&&<ReportButton targetType="POST" targetId={post.id}/>}
    </div>}
    {error&&<p role="alert" className="mc-post-error">{error}</p>}
    {comments&&<Comments post={post} onCountChange={delta=>onChange({...post,_count:{...post._count,comments:Math.max(0,post._count.comments+delta)}})}/>}
  </article>
}
