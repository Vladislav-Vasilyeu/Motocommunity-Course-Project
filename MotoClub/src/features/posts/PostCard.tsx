import { confirmAction } from '../../shared/confirm'
import AutoTextarea from '../../shared/AutoTextarea'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, getErrorMessage } from '../../shared/api'
import { formatDate, getIntlLocale, useLocale } from '../../shared/i18n'
import { useAuth } from '../auth/AuthProvider'
import { MediaGallery } from '../media/MediaUploader'
import Comments from './Comments'
import CommentActions from './CommentActions'
import { p } from './copy'
import type { RichPost } from './types'
import PostIcon from './PostIcon'
import Avatar from '../../shared/Avatar'
import GuestPostDialog from './GuestPostDialog'
import { editCopy, isPostEditable, usePostEditClock } from './editPolicy'
import './posts.css'

export default function PostCard({post,onChange,onDelete,expanded=false}:{post:RichPost;onChange:(post:RichPost)=>void;onDelete:(id:string)=>void;expanded?:boolean}) {
  useLocale();const {user}=useAuth();const navigate=useNavigate();const [comments,setComments]=useState(expanded),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reviewNote,setReviewNote]=useState('')
  const approved=(post.moderationStatus??'APPROVED')==='APPROVED'
  const isAuthor=user?.id===post.author.id
  const now=usePostEditClock(isAuthor?post:undefined)
  const canEdit=isAuthor&&isPostEditable(post,now)
  const [guestPrompt,setGuestPrompt]=useState(false)
  async function review(action:'APPROVE'|'REJECT'){await api<{post:RichPost}>(`/api/posts/${post.id}/moderation`,{method:'PATCH',body:JSON.stringify({action,note:reviewNote,updatedAt:post.updatedAt})}).then(result=>onChange(result.post))}
  async function action(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(err){setError(getErrorMessage(err))}finally{setBusy(false)}}
  return <article className="post-card panel mc-post-card" aria-busy={busy}>
    <header className="mc-post-header">
      <Link className="mc-post-person" to={`/users/${post.author.id}`}>
        <Avatar name={post.author.displayName} url={(user?.id === post.author.id ? user : post.author).profile?.avatarUrl}/>
        <strong>{post.author.displayName}</strong>
      </Link>
      {user&&<CommentActions label={p('Действия с публикацией')} disabled={busy}
        onEdit={canEdit?()=>navigate(`/posts/${post.id}/edit`):undefined}
        onDelete={user.id===post.author.id||post.canModerate?()=>{void (async()=>{if(await confirmAction(p('Удалить публикацию?'),{danger:true,confirmLabel:p('Удалить')}))void action(async()=>{await api(`/api/posts/${post.id}`,{method:'DELETE'});onDelete(post.id)})})()}:undefined}
        onReport={user.id!==post.author.id?()=>navigate(`/reports?${new URLSearchParams({targetType:'POST',targetId:post.id})}`):undefined}/>}
    </header>
    <div className="mc-post-byline">
      <Link to={`/posts/${post.id}`} aria-label={p('Открыть публикацию')}><time dateTime={post.createdAt}>{formatDate(post.createdAt,{dateStyle:'medium',timeStyle:'short'})}</time></Link>
      {post.community&&<Link to={`/communities/${post.community.id}`}>{post.community.name}</Link>}
    </div>
    {!approved&&<div className="mc-post-review-status" role="status"><strong>{p(post.moderationStatus==='REJECTED'?'Публикация отклонена':'Публикация на проверке')}</strong><p>{post.moderationStatus==='REJECTED'&&isAuthor&&!canEdit?editCopy('expired'):p(post.moderationStatus==='REJECTED'?'Исправьте публикацию и отправьте её повторно.':'Публикация появится в клубе после одобрения модератором.')}</p>{post.moderationNote&&<p>{post.moderationNote}</p>}</div>}
    {isAuthor&&<p className="mc-post-edit-deadline">{editCopy(canEdit?'deadline':'expired',post)}</p>}
    <p className="post-text mc-post-text">{post.content}</p>
    <MediaGallery items={post.media??[]}/>
    {approved&&<div className="mc-post-actionbar">
      <div className="mc-post-reactions" role="group" aria-label={p('Реакции')}>
        {(['LIKE','DISLIKE'] as const).map(kind=>{
          const label=p(kind==='LIKE'?'Лайк':'Дизлайк')
          const count=kind==='LIKE' ? post.reactionCounts.likes : post.reactionCounts.dislikes
          return <button key={kind} type="button" data-reaction={kind} aria-label={`${label}: ${count.toLocaleString(getIntlLocale())}`} title={label} aria-pressed={post.myReaction===kind} disabled={busy} onClick={()=>{if(!user){setGuestPrompt(true);return}void action(async()=>{
            const result=await api<{post:RichPost}>(`/api/posts/${post.id}/reaction`,{method:'PUT',body:JSON.stringify({kind:post.myReaction===kind?null:kind})});onChange(result.post)
          })}}><PostIcon name={kind}/><span>{new Intl.NumberFormat(getIntlLocale(), {notation:'compact',maximumFractionDigits:1}).format(count)}</span></button>
        })}
      </div>
      <button type="button" className="mc-post-comments-button" aria-label={`${p('Комментарии')}: ${post._count?.comments??0}`} aria-expanded={comments} onClick={()=>setComments(value=>!value)}><PostIcon name="message"/><span>{p('Комментарии')}</span><span>{post._count?.comments??0}</span></button>
      <button type="button" className="mc-post-save" aria-label={p(post.isSaved?'Сохранено':'Сохранить')} title={p(post.isSaved?'Сохранено':'Сохранить')} aria-pressed={post.isSaved} disabled={busy} onClick={()=>{if(!user){setGuestPrompt(true);return}void action(async()=>{
        await api(`/api/posts/${post.id}/saved`,{method:post.isSaved?'DELETE':'PUT'});onChange({...post,isSaved:!post.isSaved})
      })}}><PostIcon name="bookmark"/></button>
    </div>}
    {post.canReview&&post.moderationStatus==='PENDING'&&<div className="mc-post-review-actions"><label>{p('Комментарий модератора')}<AutoTextarea rows={2} maxLength={1000} value={reviewNote} disabled={busy} onChange={event=>setReviewNote(event.target.value)} placeholder={p('Для отклонения укажите причину')}/></label><div className="card-actions"><button className="button button-primary" disabled={busy} onClick={()=>void action(()=>review('APPROVE'))}>{p('Одобрить')}</button><button className="button button-secondary" disabled={busy||reviewNote.trim().length<3} onClick={()=>void action(()=>review('REJECT'))}>{p('Отклонить')}</button></div></div>}
    {guestPrompt&&<GuestPostDialog onClose={()=>setGuestPrompt(false)}/>}
    {error&&<p role="alert" className="mc-post-error">{error}</p>}
    {approved&&comments&&<Comments post={post} onCountChange={delta=>onChange({...post,_count:{...post._count,comments:Math.max(0,post._count.comments+delta)}})}/>}
  </article>
}
