import { getLocale, useLocale } from '../../shared/i18n'
import { confirmAction } from '../../shared/confirm'
import './relationships.css'

const en: Record<string,string> = {
  'Друзья':'Friends', 'Добавить в друзья':'Add friend', 'Оставить в подписчиках':'Keep as follower',
  'Отменить заявку':'Cancel request', 'Заявка отправлена':'Request sent',
  'Вы подписаны':'Following', 'Отписаться':'Unfollow', 'Удалить из друзей':'Remove friend',
  'Удалить из друзей? Вы перестанете быть подписаны на этого пользователя.':'Remove this friend? You will stop following this user.',
  'Отправляя заявку, вы подписываетесь на пользователя. Он может добавить вас в друзья или оставить в подписчиках.':'Sending a request follows this user. They can accept you as a friend or keep you as a follower.',
}
export const relationshipText = (key:string) => getLocale()==='en' ? en[key] ?? key : key
export type Relationship = { friend:boolean; incomingRequestId:string|null; incomingPending:boolean; outgoingRequestId:string|null; isFollowing:boolean }
export type RelationshipMutation = (path:string,method:string,body?:unknown)=>Promise<void>

export default function RelationshipActions({ userId, relationship:r, busy, mutate }: {userId:string;relationship:Relationship;busy:boolean;mutate:RelationshipMutation}) {
  useLocale()
  const c=relationshipText
  if(r.friend) return <><span className="status-pill mc-relationship-status" role="status">{c('Друзья')}</span><button className="button button-quiet" disabled={busy} onClick={async()=>{if(await confirmAction(c('Удалить из друзей? Вы перестанете быть подписаны на этого пользователя.')))void mutate(`/api/friends/${userId}`,'DELETE')}}>{c('Удалить из друзей')}</button></>
  if(r.incomingRequestId) return <><button className="button button-primary" disabled={busy} onClick={()=>void mutate(`/api/friend-requests/${r.incomingRequestId}/respond`,'POST',{status:'accept'})}>{c('Добавить в друзья')}</button>{r.incomingPending&&<button className="button button-quiet" disabled={busy} onClick={()=>void mutate(`/api/friend-requests/${r.incomingRequestId}/respond`,'POST',{status:'decline'})}>{c('Оставить в подписчиках')}</button>}</>
  if(r.outgoingRequestId) return <><span className="status-pill mc-relationship-status" role="status">{c('Заявка отправлена')}</span><button className="button button-quiet" disabled={busy} onClick={()=>void mutate(`/api/friend-requests/${r.outgoingRequestId}`,'DELETE')}>{c('Отменить заявку')}</button></>
  if(r.isFollowing) return <><span className="status-pill mc-relationship-status" role="status">{c('Вы подписаны')}</span><button className="button button-quiet" disabled={busy} onClick={()=>void mutate(`/api/users/${userId}/follow`,'DELETE')}>{c('Отписаться')}</button></>
  return <button className="button button-secondary" disabled={busy} onClick={()=>void mutate(`/api/friend-requests/${userId}`,'POST')}>{c('Добавить в друзья')}</button>
}
