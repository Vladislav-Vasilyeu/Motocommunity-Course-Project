import {entityText as t} from './entity-copy'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { formObject } from '../shared/types'
import { useLocale } from '../shared/i18n'
import { ErrorState, LoadingState, PageTitle } from '../shared/ui'
import './entity-editor.css'
import MediaUploader, {type MediaItem} from '../features/media/MediaUploader'
import MakeModelFields, {type MakeModelValue} from '../features/garage/MakeModelFields'
import type {Motorcycle} from '../shared/types'
function GarageEditorPageForm(){useLocale();const {id}=useParams(),navigate=useNavigate(),{user,loading:authLoading}=useAuth();const [editing,setEditing]=useState<Motorcycle|null>(null),[makeModel,setMakeModel]=useState<MakeModelValue>({make:'',model:''}),[media,setMedia]=useState<MediaItem[]>([]),[uploading,setUploading]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(!!id),[error,setError]=useState('');
 async function load(){setLoading(true);setError('');try{const item=(await api<{motorcycles:Motorcycle[]}>('/api/motorcycles')).motorcycles.find(row=>row.id===id);if(!item)throw new Error(t('Мотоцикл не найден'));setEditing(item);setMakeModel({make:item.make,model:item.model});setMedia(item.media??[])}catch(e){setError(getErrorMessage(e))}finally{setLoading(false)}}
 useEffect(()=>{if(id&&user)void load()},[id,user?.id]);async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();if(busy||uploading)return;setBusy(true);setError('');try{await api(`/api/motorcycles${id?`/${id}`:''}`,{method:id?'PATCH':'POST',body:JSON.stringify({...formObject(event.currentTarget),...makeModel,mediaIds:media.map(item=>item.id)})});navigate('/garage')}catch(e){setError(getErrorMessage(e))}finally{setBusy(false)}}
 if(authLoading)return <LoadingState/>;if(!user)return <Link to="/login">{t('Войти')}</Link>;if(loading)return <LoadingState/>;if(id&&!editing)return <ErrorState message={error} onRetry={load}/>;return <div className="entity-editor"><Link to="/garage">{t('← Назад')}</Link><PageTitle eyebrow="MotoClub" description="" title={id?t('Изменить мотоцикл'):t('Добавить мотоцикл')}/>{error&&<ErrorState message={error}/>}<section className="panel"><form className="form-grid"  onSubmit={save}><MakeModelFields value={makeModel} onChange={setMakeModel} disabled={busy || uploading}/><label>{t("Год")}<input name="year" disabled={busy || uploading} type="number" min="1885" max={new Date().getFullYear() + 1} defaultValue={editing?.year ?? ''}/></label><label>{t("Пробег, км")}<input name="mileage" disabled={busy || uploading} type="number" min="0" defaultValue={editing?.mileage ?? ''}/></label><div className="field-wide"><MediaUploader value={media} onChange={setMedia} accept="images" disabled={busy} onBusyChange={setUploading}/></div><div className="form-buttons"><button className="button button-primary" disabled={busy||uploading}>{busy ? t("Сохраняю…") : editing ? t("Сохранить") : t("Добавить")}</button>{editing && <button type="button" className="button button-quiet" disabled={busy || uploading} onClick={() => navigate('/garage')}>{t("Отмена")}</button>}</div></form></section></div>}

export default function GarageEditorPage(){const {id,eventId}=useParams();const {user}=useAuth();return <GarageEditorPageForm key={`${user?.id??'guest'}:${id??'new'}:${eventId??'new'}`}/> }
