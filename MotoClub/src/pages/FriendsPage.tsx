import { useRealtimeEvent } from '../features/realtime/useRealtimeEvent'
import RelationshipActions, { relationshipText as c, type Relationship } from '../features/relationships/RelationshipActions'
import './reference-account.css'
import './compact-cards.css'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { useLocale } from '../shared/i18n'
import { api, getErrorMessage } from '../shared/api'
import type { User } from '../shared/types'
import { ErrorState, LoadingState, PageTitle, SignInRequired } from '../shared/ui'
import { useDebouncedValue, usePageResource } from './usePageResource'
import ReportButton from '../features/reports/ReportButton'
import Avatar from '../shared/Avatar'
import Icon from '../shared/Icon'

type Person = User & {friendRequestId?:string|null}
type Request = { id:string;sender?:User;receiver?:User }
type Connections={friends:User[];incoming:Request[];outgoing:Request[];following:User[];followers:Person[]}
export default function FriendsPage(){
 const {user,loading:authLoading}=useAuth(),{t}=useLocale()
 const [query,setQuery]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[tab,setTab]=useState('friends')
 const q=useDebouncedValue(query)
 const connections=usePageResource<Connections>(user?'/api/connections':null,user?.id)
 const riders=usePageResource<{users:(User&{isFollowing?:boolean})[]}>(user?`/api/users?search=${encodeURIComponent(q)}`:null,user?.id)
 useRealtimeEvent('connections:changed',connections.reload)
 useRealtimeEvent('realtime:refresh',()=>{connections.refresh();riders.refresh()})
 async function action(path:string,method:string,body?:unknown){if(busy)return;setBusy(true);setError('');try{await api(path,{method,...(body?{body:JSON.stringify(body)}:{})});connections.reload();riders.reload()}catch(e){setError(getErrorMessage(e))}finally{setBusy(false)}}
 if(authLoading)return <LoadingState/>
 const data=connections.data
 function relation(u:Person):Relationship {
  const incoming=data?.incoming.find(r=>r.sender?.id===u.id)
  return {friend:Boolean(data?.friends.some(f=>f.id===u.id)),incomingRequestId:incoming?.id??data?.followers.find(f=>f.id===u.id)?.friendRequestId??null,incomingPending:Boolean(incoming),outgoingRequestId:data?.outgoing.find(r=>r.receiver?.id===u.id)?.id??null,isFollowing:Boolean(data?.following.some(f=>f.id===u.id))}
 }
 function person(u:Person){return <article className="panel person-card mc-compact-person" key={u.id}><Link to={`/users/${u.id}`} aria-label={u.displayName}><Avatar name={u.displayName} url={u.profile?.avatarUrl}/></Link><div className="mc-person-copy"><strong><Link to={`/users/${u.id}`}>{u.displayName}</Link></strong><small>{u.profile?.city||t('Райдер MotoClub')}</small></div><div className="card-actions"><RelationshipActions userId={u.id} relationship={relation(u)} busy={busy||connections.loading||!data} mutate={action}/><Link className="button button-secondary" to={`/messages/${u.id}`}>{t('Написать')}</Link><ReportButton targetType="USER" targetId={u.id}/></div></article>}

 return <div className="mc-account-page mc-connections-page"><PageTitle eyebrow={t('Люди сообщества')} title={t('Друзья и подписки')} description={t('Находите райдеров и управляйте своим кругом общения.')}/>{!user?<SignInRequired description="Войдите, чтобы управлять контактами."/>:<>
 {error&&<ErrorState message={error}/ >}{connections.error&&<ErrorState message={connections.error} onRetry={connections.reload}/>}
 <div className="personal-filters">{[['friends','Друзья'],['requests','Заявки'],['following','Подписки'],['followers','Подписчики']].map(([id,label])=><button className="category-chip" aria-pressed={tab===id} key={id} onClick={()=>setTab(id)}>{t(label)} {data&&id!=='requests'?data[id as 'friends'|'following'|'followers'].length:''}</button>)}</div>
 {connections.loading?<LoadingState/>:data&&<>
 {tab==='friends'&&<section className="list-section"><h2>{t('Мой круг')}</h2><div className="mc-people-list">{data.friends.map(person)}</div>{!data.friends.length&&<p className="muted">{t('Список пока пуст')}</p>}</section>}
 {tab==='requests'&&<><section className="list-section"><h2>{t('Входящие заявки')}</h2><div className="mc-people-list">{data.incoming.map(r=>r.sender&&person(r.sender))}</div>{!data.incoming.length&&<p className="muted">{t('Новых заявок нет.')}</p>}</section><section className="list-section"><h2>{t('Исходящие заявки')}</h2><div className="mc-people-list">{data.outgoing.map(r=>r.receiver&&person(r.receiver))}</div>{!data.outgoing.length&&<p className="muted">{t('Список пока пуст')}</p>}</section></>}
 {(tab==='following'||tab==='followers')&&<section className="list-section"><h2>{t(tab==='following'?'Подписки':'Подписчики')}</h2><div className="mc-people-list">{data[tab].map(person)}</div>{!data[tab].length&&<p className="muted">{t('Список пока пуст')}</p>}</section>}

 </>}
 <section className="list-section"><h2>{t('Найти райдера')}</h2><p className="muted">{c('Отправляя заявку, вы подписываетесь на пользователя. Он может добавить вас в друзья или оставить в подписчиках.')}</p><label className="mc-rider-search"><span>{t('Поиск')}</span><div><Icon name="search"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Имя или город')}/></div></label>{riders.loading?<LoadingState/>:riders.error?<ErrorState message={riders.error} onRetry={riders.reload}/>:!riders.data?.users.some(u=>u.id!==user.id)?<p className="muted">{t('Ничего не найдено')}</p>:<div className="mc-people-list">{riders.data?.users.filter(u=>u.id!==user.id).map(person)}</div>}</section>
 </>}</div>
}
