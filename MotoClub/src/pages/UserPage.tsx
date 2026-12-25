import { useRealtimeEvent } from '../features/realtime/useRealtimeEvent'
import RelationshipActions, { type Relationship } from '../features/relationships/RelationshipActions'
import './reference-account.css'
import Avatar from '../shared/Avatar'
import ProfileCoverImage from '../features/profile/ProfileCoverImage'
import './reference-social.css'
import { Link, useParams } from 'react-router'
import { useState } from 'react'
import { useAuth } from '../features/auth/AuthProvider'
import { useLocale } from '../shared/i18n'
import { api, getErrorMessage } from '../shared/api'
import { usePageResource } from './usePageResource'
import { ErrorState, LoadingState, PageTitle } from '../shared/ui'
import { MediaGallery, type MediaItem } from '../features/media/MediaUploader'
import ReportButton from '../features/reports/ReportButton'
import { PostsFeed } from '../features/posts'
import { p } from '../features/posts/copy'
type Profile = { garageHidden?:boolean; id:string;displayName:string;profile?:{city:string;ridingStyle:string;bio:string;avatarUrl?:string|null;coverUrl?:string|null};motorcycles:{id:string;make:string;model:string;year?:number;mileage?:number;media:MediaItem[]}[] }
export default function UserPage() {
  const {id}=useParams(),{user}=useAuth(),{t}=useLocale()
  const resource=usePageResource<{user:Profile;isFollowing:boolean;relationship:Relationship}>(id?`/api/users/${encodeURIComponent(id)}`:null,user?.id)
  const [error,setError]=useState(''),[busy,setBusy]=useState(false)
  useRealtimeEvent('connections:changed',resource.reload)
  useRealtimeEvent('realtime:refresh',resource.refresh)
  async function mutate(path:string,method:string,body?:unknown){if(busy)return;setBusy(true);setError('');try{await api(path,{method,...(body?{body:JSON.stringify(body)}:{})});resource.reload()}catch(e){setError(getErrorMessage(e))}finally{setBusy(false)}}
  if(resource.loading)return <LoadingState/>
  if(resource.error)return <ErrorState message={resource.error} onRetry={resource.reload}/>
  if(!resource.data)return null
  const profile=resource.data.user
  return <div className="mc-account-page"><PageTitle eyebrow={t('Профиль')} title={profile.displayName} description={[profile.profile?.city,profile.profile?.ridingStyle].filter(Boolean).join(' · ')}/><section className="panel mc-profile-summary"><ProfileCoverImage url={profile.profile?.coverUrl}/><div className="mc-profile-identity"><Avatar name={profile.displayName} url={profile.profile?.avatarUrl} className="mc-profile-avatar"/><h2>{profile.displayName}</h2><p className="mc-profile-bio">{profile.profile?.bio}</p><div className="card-actions">{user&&user.id!==id&&<>{resource.data.relationship&&<RelationshipActions userId={id!} relationship={resource.data.relationship} busy={busy} mutate={mutate}/>}<Link className="button button-secondary" to={`/messages/${id}`}>{t('Написать')}</Link><ReportButton targetType="USER" targetId={id!}/></>}{!user&&<Link className="button button-primary" to="/login">{t('Войти')}</Link>}</div>{error&&<ErrorState message={error}/>}</div></section><section aria-labelledby="user-posts-title"><h2 id="user-posts-title">{p('Публикации')}</h2><PostsFeed authorId={profile.id} canPost={false}/></section><h2>{t('Гараж')}</h2>{profile.garageHidden?<p className="muted">{t('Пользователь скрыл свой гараж')}</p>:!profile.motorcycles.length?<p className="muted">{t('В гараже пока нет мотоциклов')}</p>:null}<div className="card-grid">{profile.motorcycles.map(bike=><article className="panel mc-vehicle-card" key={bike.id}><MediaGallery items={bike.media}/><div className="mc-card-body"><h3>{bike.make} {bike.model}</h3><p>{bike.year} · {bike.mileage??0} {t('км')}</p></div></article>)}</div></div>
}
