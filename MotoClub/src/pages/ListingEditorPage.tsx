import {entityText as t} from './entity-copy'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { formObject } from '../shared/types'
import { useLocale } from '../shared/i18n'
import { ErrorState, LoadingState, PageTitle } from '../shared/ui'
import AutoTextarea from '../shared/AutoTextarea'
import './entity-editor.css'
import MediaUploader, { type MediaItem } from '../features/media/MediaUploader'
import type { Listing } from '../shared/types'
const categories = ['Все категории', 'Мотоциклы', 'Экипировка', 'Запчасти', 'Аксессуары']
function ListingEditorPageForm(){
 useLocale(); const {id}=useParams();const navigate=useNavigate();const {user,loading:authLoading}=useAuth();
 const [editing,setEditing]=useState<Listing|null>(null),[media,setMedia]=useState<MediaItem[]>([]),[uploading,setUploading]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(!!id),[error,setError]=useState('');
 async function load(){setLoading(true);setError('');try{const {listing:item}=await api<{listing:Listing}>(`/api/listings/${id}`);if(!item||item.seller.id!==user?.id)throw new Error(t('Объявление недоступно'));setEditing(item);setMedia(item.media??[])}catch(e){setError(getErrorMessage(e))}finally{setLoading(false)}}
 useEffect(()=>{if(id&&user)void load()},[id,user?.id]);
 async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();if(busy||uploading)return;setBusy(true);setError('');try{await api(`/api/listings${id?`/${id}`:''}`,{method:id?'PATCH':'POST',body:JSON.stringify({...formObject(event.currentTarget),mediaIds:media.map(item=>item.id)})});navigate('/market')}catch(e){setError(getErrorMessage(e))}finally{setBusy(false)}}
 if(authLoading)return <LoadingState/>;if(!user)return <Link to="/login">{t('Войти')}</Link>;if(loading)return <LoadingState/>;if(id&&!editing)return <ErrorState message={error} onRetry={load}/>;
 return <div className="entity-editor"><Link to="/market">{t('← Назад')}</Link><PageTitle eyebrow="MotoClub" description="" title={id?t('Изменить объявление'):t('Разместить объявление')}/>{error&&<ErrorState message={error}/>}<section className="panel"><form className="form-grid"  onSubmit={save}><label className="field-wide">{t("Название")}<input disabled={busy} name="title" required minLength={4} maxLength={120} defaultValue={editing?.title}/></label><label>{t("Категория")}<select disabled={busy} name="category" defaultValue={editing?.category ?? 'Мотоциклы'}>{categories.slice(1).map((item) => <option key={item} value={item}>{t(item)}</option>)}</select></label><label>{t("Цена, BYN")}<input disabled={busy} name="price" type="number" min="0" max="999999999" step="0.01" required defaultValue={editing?.price}/></label><label>{t("Состояние")}<select disabled={busy} name="condition" defaultValue={editing?.condition ?? 'used'}><option value="new">{t("Новое")}</option><option value="used">{t("С пробегом")}</option><option value="for-parts">{t("На запчасти")}</option></select></label><label>{t("Город")}<input disabled={busy} name="city" maxLength={100} defaultValue={editing?.city}/></label><label className="field-wide">{t("Описание")}<AutoTextarea disabled={busy} name="description" maxLength={3000} rows={3} defaultValue={editing?.description}/></label><div className="field-wide"><MediaUploader value={media} onChange={setMedia} accept="images" disabled={busy} onBusyChange={setUploading}/></div><div className="form-buttons"><button className="button button-primary" disabled={busy || uploading}>{busy ? t("Сохраняю…") : editing ? t("Сохранить") : t("Разместить")}</button>{editing && <button type="button" className="button button-quiet" disabled={busy || uploading} onClick={() => navigate('/market')}>{t("Отмена")}</button>}</div></form></section></div>
}

export default function ListingEditorPage(){const {id,eventId}=useParams();const {user}=useAuth();return <ListingEditorPageForm key={`${user?.id??'guest'}:${id??'new'}:${eventId??'new'}`}/> }
