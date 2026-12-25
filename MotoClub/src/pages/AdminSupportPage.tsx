import AutoTextarea from '../shared/AutoTextarea'
import { useEffect, useState, type FormEvent } from 'react'
import { api, getErrorMessage } from '../shared/api'
import { t, useLocale, formatDate } from '../shared/i18n'
import { ErrorState, LoadingState, PageTitle } from '../shared/ui'
import { useAuth } from '../features/auth/AuthProvider'
import type { AdminAppeal, AdminAppealsPage } from '../features/support/types'
function AppealCard({appeal,onSaved}:{appeal:AdminAppeal;onSaved:()=>void}){
 const [reply,setReply]=useState(appeal.reply),[unblock,setUnblock]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{await api('/api/admin/support/'+appeal.id,{method:'PATCH',body:JSON.stringify({reply,status:'ANSWERED',unblock})});onSaved()}catch(e){setError(getErrorMessage(e))}finally{setBusy(false)}}
 return <article className="panel admin-support-card"><h2>{appeal.user.displayName}</h2><p>{appeal.user.email} · {formatDate(appeal.createdAt)} · {t(appeal.status==='OPEN'?'Ожидает ответа':'Ответ получен')}</p>{(appeal.blockReason || appeal.user.isBlocked) && <p>{t('Причина блокировки')}: {appeal.blockReason||t('Причина не указана')}</p>}<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{appeal.message}</p><form className="auth-form" onSubmit={submit}><label>{t('Ответ поддержки')}<AutoTextarea minLength={2} maxLength={3000} required value={reply} onChange={e=>setReply(e.target.value)} disabled={busy}/></label>{appeal.user.isBlocked&&<label><input type="checkbox" checked={unblock} onChange={e=>setUnblock(e.target.checked)} disabled={busy}/>{t('Разблокировать аккаунт')}</label>}{error&&<p role="alert" className="form-error">{error}</p>}<button className="button button-primary" disabled={busy}>{t(busy?'Сохраняю…':'Отправить ответ')}</button></form></article>
}
export default function AdminSupportPage(){
 useLocale()
 const {user}=useAuth()
 const [status,setStatus]=useState('OPEN')
 const [search,setSearch]=useState('')
 const [query,setQuery]=useState('')
 const [page,setPage]=useState(1)
 const [pageSize,setPageSize]=useState(20)
 const [refresh,setRefresh]=useState(0)
 const [data,setData]=useState<AdminAppealsPage|null>(null)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 useEffect(()=>{
  if(user?.role!=='ADMIN')return
  const controller=new AbortController()
  setLoading(true)
  setError('')
  const params=new URLSearchParams({status,q:query,page:String(page),pageSize:String(pageSize)})
  api<AdminAppealsPage>('/api/admin/support?'+params,{signal:controller.signal})
   .then(result=>{if(!controller.signal.aborted)setData(result)})
   .catch(error=>{if(!controller.signal.aborted)setError(getErrorMessage(error))})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return ()=>controller.abort()
 },[status,query,page,pageSize,refresh,user?.role])
 function find(event:FormEvent){event.preventDefault();setPage(1);setQuery(search.trim());setRefresh(value=>value+1)}
 if(user?.role!=='ADMIN')return <ErrorState message={t('Требуются права администратора')}/>
 const pagination=data?.pagination
 return <section aria-busy={loading}>
  <PageTitle eyebrow="MotoClub" title={t('Обращения в поддержку')} description={t('Рассмотрите обращение, ответьте пользователю и при необходимости снимите блокировку.')}/>
  <form className="panel auth-form admin-support-filters" onSubmit={find}>
   <label>{t('Поиск обращений')}<input type="search" disabled={loading} value={search} maxLength={100} onChange={event=>setSearch(event.target.value)} placeholder={t('Имя, email или текст обращения')}/></label>
   <button className="button button-secondary" disabled={loading}>{t('Найти')}</button>
   <label>{t('Статус')}<select disabled={loading} value={status} onChange={event=>{setStatus(event.target.value);setPage(1)}}>
    <option value="OPEN">{t('Ожидает ответа')}</option><option value="ANSWERED">{t('Ответ получен')}</option><option value="ALL">{t('Все')}</option>
   </select></label>
   <label>{t('На странице')}<select disabled={loading} value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(1)}}><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option></select></label>
   <button type="button" className="button button-secondary" disabled={loading} onClick={()=>setRefresh(value=>value+1)}>{t('Обновить')}</button>
  </form>
  {loading&&<LoadingState/>}
  {error&&<ErrorState message={error} onRetry={()=>setRefresh(value=>value+1)}/>}
  <fieldset disabled={loading} style={{border:0,padding:0,margin:0,minWidth:0}}>
   {data?.appeals.length?data.appeals.map(appeal=><AppealCard key={appeal.id+':'+appeal.updatedAt} appeal={appeal} onSaved={()=>setRefresh(value=>value+1)}/>):!loading&&!error?<p>{t('Обращений пока нет')}</p>:null}
  </fieldset>
   {pagination&&<nav aria-label={t('Страницы обращений')} className="form-actions">
    <button className="button button-secondary" disabled={loading||pagination.page<=1} onClick={()=>setPage(1)}>{t('Первая страница')}</button>
    <button className="button button-secondary" disabled={loading||pagination.page<=1} onClick={()=>setPage(pagination.page-1)}>{t('Назад')}</button>
    <span role="status">{t('Страница {page} из {pages}. Всего: {total}',pagination)}</span>
    <button className="button button-secondary" disabled={loading||pagination.page>=pagination.pages} onClick={()=>setPage(pagination.page+1)}>{t('Далее')}</button>
    <button className="button button-secondary" disabled={loading||pagination.page>=pagination.pages} onClick={()=>setPage(pagination.pages)}>{t('Последняя страница')}</button>
   </nav>}
 </section>
}
