import { useState } from 'react'
import { Link } from 'react-router'
import Avatar from '../../shared/Avatar'
import { api, getErrorMessage } from '../../shared/api'
import { useLocale } from '../../shared/i18n'
import { uploadMedia } from '../media/uploadMedia'

export default function GroupPhoto({endpoint,name,url,canManage,clubId,onSaved}:{endpoint:string;name:string;url?:string|null;canManage:boolean;clubId?:string|null;onSaved:()=>void}) {
 const {locale}=useLocale()
 const c=(ru:string,en:string)=>locale==='ru'?ru:en
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 const [saved,setSaved]=useState(false)
 async function save(file?:File) {
  if(busy)return
  setError('');setSaved(false)
  if(file&&(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||file.size>10*1024*1024)){setError(c('Выберите JPEG, PNG, WebP или GIF до 10 МБ.','Choose JPEG, PNG, WebP or GIF up to 10 MB.'));return}
  setBusy(true)
  let uploaded:string|undefined
  try {
   if(file){const result=await uploadMedia([file]);uploaded=result.media[0]?.id;if(!uploaded)throw new Error(c('Не удалось загрузить фото','Could not upload photo'))}
   await api(endpoint,{method:'PATCH',body:JSON.stringify({avatarMediaId:uploaded??null})})
   setSaved(true);window.dispatchEvent(new Event('motoclub:conversations-changed'));onSaved()
  }catch(e){if(uploaded)await api(`/api/media/${uploaded}`,{method:'DELETE'}).catch(()=>{});setError(getErrorMessage(e))}
  finally{setBusy(false)}
 }
 return <section className="panel group-photo-panel" aria-busy={busy}><h2>{c('Фото группы','Group photo')}</h2><div className="group-photo-controls"><Avatar name={name} url={url} decorative={false}/>{canManage&&<div><label className="group-photo-upload">{c('Загрузить фото','Upload photo')}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void save(file)}}/></label>{url&&<button type="button" className="button button-quiet" disabled={busy} onClick={()=>void save()}>{c('Удалить фото','Remove photo')}</button>}</div>}</div><p className="feature-muted">{busy?c('Сохраняю фото…','Saving photo…'):clubId?c('Фото этого чата совпадает с аватаром клуба.','This chat uses its club photo.'):canManage?c('JPEG, PNG, WebP или GIF до 10 МБ.','JPEG, PNG, WebP or GIF up to 10 MB.'):c('Фото группы меняет владелец.','The group owner manages its photo.')}</p>{clubId&&<Link to={`/communities/${clubId}`}>{c('Открыть клуб','Open club')}</Link>}{saved&&<p className="success-message" role="status">{c("Фото сохранено","Photo saved")}</p>}{error&&<p className="form-error" role="alert">{error}</p>}</section>
}
