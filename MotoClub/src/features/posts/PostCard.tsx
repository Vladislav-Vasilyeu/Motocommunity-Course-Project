import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, getErrorMessage } from '../../shared/api'
import { formatDate, getIntlLocale, useLocale } from '../../shared/i18n'
import { useAuth } from '../auth/AuthProvider'
import ReportButton from '../reports/ReportButton'
import { MediaGallery } from '../media/MediaUploader'
import Comments from './Comments'
import CommentActions from './CommentActions'
import { p } from './copy'
import type { RichPost } from './types'
import PostIcon from './PostIcon'
import Avatar from '../../shared/Avatar'
import './posts.css'

export default function PostCard({post,onChange,onDelete,expanded=false}:{post:RichPost;onChange:(post:RichPost)=>void;onDelete:(id:string)=>void;expanded?:boolean}) {
  useLocale();const {user}=useAuth();const navigate=useNavigate();const [comments,setComments]=useState(expanded),[busy,setBusy]=useState(false),[error,setError]=useState('')
  async function action(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(err){setError(getErrorMessage(err))}finally{setBusy(false)}}
  return <article className="post-card panel mc-post-card" aria-busy={busy}>
    <header className="mc-post-header">
      <Link className="mc-post-person" to={`/users/${post.author.id}`}>
        <Avatar name={post.author.displayName} url={(user?.id === post.author.id ? user : post.author).profile?.avatarUrl}/>
        <strong>{post.author.displayName}</strong>
      </Link>
      {user&&(user.id===post.author.id||post.canModerate)&&<CommentActions label={p('Действия с публикацией')} disabled={busy}
        onEdit={user.id===post.author.id?()=>navigate(`/posts/${post.id}/edit`):undefined}
        onDelete={()=>{if(confirm(p('Удалить публикацию?')))void action(async()=>{await api(`/api/posts/${post.id}`,{method:'DELETE'});onDelete(post.id)})}}/>}
    </header>
    <div className="mc-post-byline">
      <Link to={`/posts/${post.id}`} aria-label={p('Открыть публикацию')}><time dateTime={post.createdAt}>{formatDate(post.createdAt,{dateStyle:'medium',timeStyle:'short'})}</time></Link>
      {post.community&&<Link to={`/communities/${post.community.id}`}>{post.community.name}</Link>}
    </div>
    <p className="post-text mc-post-text">{post.content}</p>
    <MediaGallery items={post.media??[]}/>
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
    {user&&user.id!==post.author.id&&<div className="mc-post-management"><ReportButton targetType="POST" targetId={post.id}/></div>}
    {error&&<p role="alert" className="mc-post-error">{error}</p>}
    {comments&&<Comments post={post} onCountChange={delta=>onChange({...post,_count:{...post._count,comments:Math.max(0,post._count.comments+delta)}})}/>}
  </article>
}
