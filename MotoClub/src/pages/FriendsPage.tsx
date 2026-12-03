import { confirmAction } from '../shared/confirm'
import './reference-account.css'
import './compact-cards.css'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { useLocale } from '../shared/i18n'
import { api, getErrorMessage } from '../shared/api'
import type { User } from '../shared/types'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'
import { useDebouncedValue, usePageResource } from './usePageResource'
import ReportButton from '../features/reports/ReportButton'
import Avatar from '../shared/Avatar'
import Icon from '../shared/Icon'

type Request = { id:string;sender?:User;receiver?:User }
type Connections={friends:User[];incoming:Request[];outgoing:Request[];following:User[];followers:User[]}
export default function FriendsPage(){
 const {user,loading:authLoading}=useAuth(),{t}=useLocale()
 const [query,setQuery]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[tab,setTab]=useState('friends')
 const q=useDebouncedValue(query)
 const connections=usePageResource<Connections>(user?'/api/connections':null,user?.id)
 const riders=usePageResource<{users:(User&{isFollowing?:boolean})[]}>(user?`/api/users?search=${encodeURIComponent(q)}`:null,user?.id)
 async function action(path:string,method:string,body?:unknown){setBusy(true);setError('');try{await api(path,{method,...(body?{body:JSON.stringify(body)}:{})});connections.reload();riders.reload()}catch(e){setError(getErrorMessage(e))}finally{setBusy(false)}}
 if(authLoading)return <LoadingState/>
 const data=connections.data
 function person(u:User,buttons:React.ReactNode){return <article className="panel person-card mc-compact-person" key={u.id}><Link to={`/users/${u.id}`} aria-label={u.displayName}><Avatar name={u.displayName} url={u.profile?.avatarUrl}/></Link><div className="mc-person-copy"><strong><Link to={`/users/${u.id}`}>{u.displayName}</Link></strong><small>{u.profile?.city||t('Райдер MotoClub')}</small></div><div className="card-actions">{buttons}<Link className="button button-secondary" to={`/messages/${u.id}`}>{t('Написать')}</Link><ReportButton targetType="USER" targetId={u.id}/></div></article>}
 return <div className="mc-account-page mc-connections-page"><PageTitle eyebrow={t('Люди сообщества')} title={t('Друзья и подписки')} description={t('Находите райдеров и управляйте своим кругом общения.')}/>{!user?<EmptyState title={t('Войдите в аккаунт')} description={t('Войдите, чтобы управлять контактами.')} action={<Link className="button button-primary" to="/login">{t('Войти')}</Link>}/>:<>
 {error&&<ErrorState message={error}/ >}{connections.error&&<ErrorState message={connections.error} onRetry={connections.reload}/>}
 <div className="personal-filters">{[['friends','Друзья'],['requests','Заявки'],['following','Подписки'],['followers','Подписчики']].map(([id,label])=><button className="category-chip" aria-pressed={tab===id} key={id} onClick={()=>setTab(id)}>{t(label)} {data&&id!=='requests'?data[id as 'friends'|'following'|'followers'].length:''}</button>)}</div>
 {connections.loading?<LoadingState/>:data&&<>
 {tab==='friends'&&<section className="list-section"><h2>{t('Мой круг')}</h2><div className="mc-people-list">{data.friends.map(u=>person(u,<button className="button button-danger-quiet" disabled={busy} onClick={async()=>{if(await confirmAction(t('Удалить из друзей?')))void action(`/api/friends/${u.id}`,'DELETE')}}>{t('Удалить из друзей')}</button>))}</div>{!data.friends.length&&<p className="muted">{t('Список пока пуст')}</p>}</section>}
 {tab==='requests'&&<><section className="list-section"><h2>{t('Входящие заявки')}</h2><div className="mc-people-list">{data.incoming.map(r=>r.sender&&person(r.sender,<><button className="button button-primary" disabled={busy} onClick={()=>void action(`/api/friend-requests/${r.id}/respond`,'POST',{status:'accept'})}>{t('Принять')}</button><button className="button button-quiet" disabled={busy} onClick={()=>void action(`/api/friend-requests/${r.id}/respond`,'POST',{status:'decline'})}>{t('Отклонить')}</button></>))}</div>{!data.incoming.length&&<p className="muted">{t('Новых заявок нет.')}</p>}</section><section className="list-section"><h2>{t('Исходящие заявки')}</h2><div className="mc-people-list">{data.outgoing.map(r=>r.receiver&&person(r.receiver,<button className="button button-quiet" disabled={busy} onClick={()=>void action(`/api/friend-requests/${r.id}`,'DELETE')}>{t('Отозвать заявку')}</button>))}</div>{!data.outgoing.length&&<p className="muted">{t('Список пока пуст')}</p>}</section></>}
 {(tab==='following'||tab==='followers')&&<section className="list-section"><h2>{t(tab==='following'?'Подписки':'Подписчики')}</h2><div className="mc-people-list">{data[tab].map(u=>person(u,data.following.some(f=>f.id===u.id)?<button className="button button-quiet" disabled={busy} onClick={()=>void action(`/api/users/${u.id}/follow`,'DELETE')}>{t('Отписаться')}</button>:<button className="button button-primary" disabled={busy} onClick={()=>void action(`/api/users/${u.id}/follow`,'PUT')}>{t('Подписаться')}</button>))}</div>{!data[tab].length&&<p className="muted">{t('Список пока пуст')}</p>}</section>}
 </>}
 <section className="list-section"><h2>{t('Найти райдера')}</h2><label className="mc-rider-search"><span>{t('Поиск')}</span><div><Icon name="search"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Имя или город')}/></div></label>{riders.loading?<LoadingState/>:riders.error?<ErrorState message={riders.error} onRetry={riders.reload}/>:!riders.data?.users.some(u=>u.id!==user.id)?<p className="muted">{t('Ничего не найдено')}</p>:<div className="mc-people-list">{riders.data?.users.filter(u=>u.id!==user.id).map(u=>person(u,<>{data?.friends.some(f=>f.id===u.id)?<span className="status-pill">{t('Друзья')}</span>:<button className="button button-secondary" disabled={busy||data?.outgoing.some(r=>r.receiver?.id===u.id)||data?.incoming.some(r=>r.sender?.id===u.id)} onClick={()=>void action(`/api/friend-requests/${u.id}`,'POST')}>{t(data?.outgoing.some(r=>r.receiver?.id===u.id)?'Заявка отправлена':'Добавить в друзья')}</button>}<button className="button button-quiet" disabled={busy} onClick={()=>void action(`/api/users/${u.id}/follow`,u.isFollowing?'DELETE':'PUT')}>{t(u.isFollowing?'Отписаться':'Подписаться')}</button></>))}</div>}</section>
 </>}</div>
}
