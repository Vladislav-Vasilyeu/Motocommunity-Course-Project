import { editCopy, isPostEditable, usePostEditClock } from './editPolicy'
import AutoTextarea from '../../shared/AutoTextarea'
import { useState, type FormEvent } from 'react'
import { ApiError, api, getErrorMessage } from '../../shared/api'
import { useLocale } from '../../shared/i18n'
import MediaUploader, { type MediaItem } from '../media/MediaUploader'
import { p } from './copy'
import type { RichPost } from './types'

export default function PostEditor({ post, communityId, onSaved, onCancel }: { post?:RichPost;communityId?:string;onSaved:(post:RichPost)=>void;onCancel?:()=>void }) {
  useLocale()
  const now = usePostEditClock(post)
  const [serverExpired, setServerExpired] = useState(false)
  const expired = Boolean(post && (!isPostEditable(post, now) || serverExpired))
  const inClub=Boolean(communityId||post?.communityId)
  const [media,setMedia]=useState<MediaItem[]>(post?.media ?? [])
  const [uploading,setUploading]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [success,setSuccess]=useState(false)
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (expired) { setError(editCopy('expired')); return }; const form=event.currentTarget; const data=new FormData(form)
    setBusy(true);setError('');setSuccess(false)
    try { const result=await api<{post:RichPost}>(post ? `/api/posts/${post.id}`:'/api/posts',{method:post?'PATCH':'POST',body:JSON.stringify({content:data.get('content'),visibility:data.get('visibility')||undefined,communityId,mediaIds:media.map(item=>item.id)})}); onSaved(result.post); if(!post){form.reset();setMedia([]);setSuccess(true)} }
    catch(err){if (err instanceof ApiError && err.code === 'POST_EDIT_EXPIRED') { setServerExpired(true); setError(editCopy('expired')) } else setError(getErrorMessage(err))}finally{setBusy(false)}
  }
  return <form className="mc-post-editor composer" onSubmit={submit}>{post&&<p role="status" className="mc-post-club-note">{editCopy(expired ? 'expired' : 'deadline', post)}</p>}<label>{p('Текст публикации')}<AutoTextarea name="content" maxLength={10000} defaultValue={post?.content} placeholder={p('Что хотите рассказать другим райдерам?')}/></label>{inClub?<p className="mc-post-club-note">{p('Публикация будет видна только в клубе после проверки модератором. После редактирования потребуется повторная проверка.')}</p>:<label>{p('Видимость')}<select name="visibility" defaultValue={post?.visibility ?? ''}>{!post&&<option value="">{p('По настройкам профиля')}</option>}<option value="PUBLIC">{p('Для всех')}</option><option value="FRIENDS">{p('Для друзей')}</option><option value="PRIVATE">{p('Только я')}</option></select></label>}<MediaUploader value={media} onChange={setMedia} onBusyChange={setUploading} disabled={busy||expired}/>{error&&<p role="alert" className="mc-post-error">{error}</p>}{success&&<p className="mc-post-success" role="status">{p(inClub?'Публикация отправлена на проверку.':'Публикация опубликована.')}</p>}<div className="card-actions">{onCancel&&<button type="button" className="button button-quiet" onClick={onCancel} disabled={busy||uploading}>{p('Отмена')}</button>}<button className="button button-primary" disabled={busy||uploading||expired}>{p(busy?'Сохраняю…':inClub?'Отправить на проверку':post?'Сохранить':'Опубликовать')}</button></div></form>
}
