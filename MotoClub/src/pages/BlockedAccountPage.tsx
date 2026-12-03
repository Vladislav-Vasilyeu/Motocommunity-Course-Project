import AutoTextarea from '../shared/AutoTextarea'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, ApiError, getErrorMessage } from '../shared/api'
import { t, useLocale, formatDate } from '../shared/i18n'
import { ErrorState, LoadingState, PageTitle } from '../shared/ui'
import type { SupportOverview } from '../features/support/types'
export default function BlockedAccountPage() {
 useLocale()
 const [data,setData]=useState<SupportOverview|null>(null),[error,setError]=useState(''),[identity,setIdentity]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 async function load(){setLoading(true);setError('');try{setData(await api<SupportOverview>('/api/support/appeals'));setIdentity(false)}catch(e){setIdentity(e instanceof ApiError&&e.code==='SUPPORT_SESSION_REQUIRED');setError(getErrorMessage(e))}finally{setLoading(false)}}
 useEffect(()=>{void load()},[])
 async function send(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{await api('/api/support/appeals',{method:'POST',body:JSON.stringify({message})});setMessage('');await load()}catch(e){setError(getErrorMessage(e))}finally{setBusy(false)}}
 return <section className="panel"><PageTitle eyebrow="MotoClub" title={t(data?.isBlocked===false?'Аккаунт разблокирован':'Аккаунт заблокирован')} description={t(data?.isBlocked===false?'Вы можете снова войти в аккаунт.':'Обратитесь в поддержку, чтобы обжаловать блокировку.')} action={data?.isBlocked===false?<Link className="button button-primary" to="/login">{t('Войти')}</Link>:undefined} />
 {loading?<LoadingState/>:identity?<p>{t('Войдите снова, чтобы подтвердить личность и увидеть причину блокировки.')} <Link to="/login">{t('Войти')}</Link></p>:<>
 {data&&<>{data.isBlocked&&<><h2>{t('Причина блокировки')}</h2><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{data.blockReason||t('Причина не указана')}</p></>}
 {data.isBlocked&&!data.appeals.some(a=>a.status==='OPEN')&&<form className="auth-form" onSubmit={send}><label>{t('Обращение в поддержку')}<AutoTextarea value={message} onChange={e=>setMessage(e.target.value)} minLength={10} maxLength={3000} required disabled={busy}/></label><p>{t('От 10 до 3000 символов. Не более трёх обращений за сутки.')}</p><button className="button button-primary" disabled={busy}>{t(busy?'Отправляю…':'Отправить обращение')}</button></form>}
 <h2>{t('Мои обращения')}</h2>{!data.appeals.length&&<p>{t('Обращений пока нет')}</p>}{data.appeals.map(a=><article className="panel" key={a.id}><p>{formatDate(a.createdAt)} · {t(a.status==='OPEN'?'Ожидает ответа':'Ответ получен')}</p><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{a.message}</p>{a.reply&&<><strong>{t('Ответ поддержки')}</strong><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{a.reply}</p></>}</article>)}
 </>}
 </>}
 {error&&!identity&&<ErrorState message={error} onRetry={()=>void load()}/>}
 <div className="form-actions"><button className="button button-secondary" disabled={loading||busy} onClick={()=>void load()}>{t('Обновить')}</button>{data?.isBlocked!==false&&<Link className="button button-secondary" to="/login">{t('Войти в другой аккаунт')}</Link>}</div>
 </section>
}
