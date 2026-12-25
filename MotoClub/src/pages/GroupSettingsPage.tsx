import GroupPhoto from '../features/messages/GroupPhoto'
import './group-chat.css'
import { useState, useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { t, useLocale } from '../shared/i18n'
import { EmptyState, ErrorState, LoadingState } from '../shared/ui'
import { useDebouncedValue, usePageResource } from './usePageResource'
import { useRealtimeEvent } from '../features/realtime/useRealtimeEvent'
import Avatar from '../shared/Avatar'
import { confirmAction } from '../shared/confirm'
import { chatText as c } from '../features/realtime/copy'
import type { GroupHistory } from '../features/realtime/types'

export default function GroupSettingsPage() {
  useLocale()
  const { groupId } = useParams()
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const endpoint = `/api/groups/${encodeURIComponent(groupId ?? '')}`
  const key = `${user?.id}:${groupId}`
  const active = useRef(key)
  active.current = key
  const resource = usePageResource<GroupHistory>(user && groupId ? `${endpoint}/messages` : null, user?.id)
  const data = resource.data
  const owner = data?.group.ownerId === user?.id
  const clubChat=Boolean(data?.group.communityId)
  const canManage=owner&&!clubChat
  const [query, setQuery] = useState('')
  const [name, setName] = useState({ key: '', value: '' })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState({ key: '', text: '' })
  const pending = busy === key
  const groupName = name.key === key ? name.value : data?.group.name ?? ''
  const search = useDebouncedValue(query.trim())
  const people = usePageResource<{ users: {id:string;displayName:string}[] }>(user && canManage && search.length >= 2 ? `/api/users?search=${encodeURIComponent(search)}` : null, user?.id)
  useRealtimeEvent<{groupId:string}>('group:changed', event => { if(event.groupId === groupId) resource.reload() })
  useRealtimeEvent<{groupId:string}>('group:removed', event => { if(event.groupId === groupId) navigate('/messages', {replace:true}) })
  useRealtimeEvent('realtime:refresh', resource.refresh)
  async function operation(path:string, method:string, body?:object, leave=false) {
    if(pending) return
    if ((method === 'DELETE' || path === '/owner' || leave) && !await confirmAction(c(leave && clubChat ? 'Выйти из чата клуба? Вы останетесь участником клуба и сможете вернуться.' : leave ? 'Выйти из группы' : path === '/owner' ? 'Передать права' : 'Удалить участника'), { danger: method === 'DELETE' || leave })) return
    const requestKey = key
    setBusy(key); setError({key,text:''})
    try {
      await api(`${endpoint}${path}`, {method, ...(body ? {body:JSON.stringify(body)} : {})})
      if(active.current !== requestKey) return
      if(leave) {window.dispatchEvent(new Event('motoclub:conversations-changed'));navigate('/messages')}
      else {setQuery('');setName({key:'',value:''});resource.reload()}
    } catch(cause) {if(active.current === requestKey) setError({key,text:getErrorMessage(cause)})}
    finally {setBusy(value => value === requestKey ? '' : value)}
  }
  if(authLoading) return <LoadingState/>
  if(!user) return <EmptyState title={c('Группа')} description={t('Войдите, чтобы прочитать сообщения.')} action={<Link to="/login" className="button button-primary">{t('Войти')}</Link>}/>
  return <div className="mc-group-settings-page">
    <header className="mc-chat-header"><Link to={`/groups/${groupId}`} className="button button-quiet">← {c('Группа')}</Link><h1>{data?.group.name ?? c('Группа')}</h1></header>
    {error.key === key && error.text && <ErrorState message={error.text}/>}
    {resource.loading ? <LoadingState/> : resource.error ? <ErrorState message={resource.error} onRetry={resource.reload}/> : data && <>
      <GroupPhoto key={key} endpoint={endpoint} name={data.group.name} url={data.group.avatarUrl} canManage={canManage} clubId={data.group.communityId} onSaved={resource.refresh}/><aside className="panel group-management"><h2>{c('Участники')} · {data.group.members.length}</h2>{clubChat&&<div className="group-club-note"><p>{c('Участники и название этого чата управляются в клубе.')}</p><Link className="button button-secondary" to={`/communities/${data.group.communityId}`}>{c('Открыть клуб')}</Link><p className="feature-muted">{c('Вы останетесь участником клуба и сможете вернуться в чат со страницы клуба.')}</p></div>}
        {canManage && <form className="group-rename-form" onSubmit={event => { event.preventDefault(); void operation('', 'PATCH', { name: groupName.trim() }) }}><label>{c('Название группы')}<input required maxLength={100} disabled={pending} value={groupName} onChange={event => setName({ key, value: event.target.value })}/></label><button className="button button-secondary" disabled={pending || !groupName.trim()}>{c('Переименовать')}</button></form>}
        <ul className="group-members">{data.group.members.map(item => <li key={item.userId}><Link className="group-member-identity" to={`/users/${item.userId}`}><Avatar name={item.user.displayName}/><span><strong>{item.user.displayName}</strong>{item.userId === data.group.ownerId && <small>{c('Владелец')}</small>}</span></Link>{canManage && item.userId !== user.id && <div className="group-member-actions"><button className="button button-secondary" disabled={pending} onClick={() => void operation('/owner', 'POST', { userId: item.userId })}>{c('Передать права')}</button><button className="button button-quiet" disabled={pending} onClick={() => void operation(`/members/${encodeURIComponent(item.userId)}`, 'DELETE')}>{c('Удалить участника')}</button></div>}</li>)}</ul>
        {canManage && <div className="group-add-members"><label>{c('Найти участника')}<input type="search" maxLength={100} disabled={pending} value={query} onChange={event => setQuery(event.target.value)} placeholder={t('Введите минимум два символа.')}/></label>{people.loading ? <LoadingState/> : people.error ? <ErrorState message={people.error} onRetry={people.reload}/> : people.data && <ul className="group-members">{people.data.users.filter(person => !data.group.members.some(item => item.userId === person.id)).map(person => <li key={person.id}><span className="group-member-identity"><Avatar name={person.displayName}/><strong>{person.displayName}</strong></span><button className="button button-secondary" disabled={pending} onClick={() => void operation('/members', 'POST', { userId: person.id })}>{c('Добавить')}</button></li>)}{!people.data.users.some(person => !data.group.members.some(item => item.userId === person.id)) && <li>{t('Участники не найдены. Попробуйте другое имя.')}</li>}</ul>}</div>}
        {canManage && (data.group._count?.members??data.group.members.length) > 1 && <p className="feature-muted">{c('Сначала передайте права владельца другому участнику.')}</p>}
        <button className="button button-secondary" disabled={pending || (canManage && (data.group._count?.members??data.group.members.length) > 1)} onClick={() => void operation('/leave', 'POST', undefined, true)}>{c('Выйти из группы')}</button>
      </aside>
    </>}
  </div>
}
