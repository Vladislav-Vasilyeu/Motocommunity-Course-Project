import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import AutoTextarea from '../shared/AutoTextarea'
import PasswordInput from '../shared/PasswordInput'
import { api, ApiError, getErrorMessage } from '../shared/api'
import { useAuth } from '../features/auth/AuthProvider'
import { useLocale, formatDate } from '../shared/i18n'
import { ErrorState, LoadingState, PageTitle } from '../shared/ui'
import type { SupportOverview } from '../features/support/types'
import './settings.css'

export default function SupportPage({ blockedPage = false }: { blockedPage?: boolean } = {}) {
 const { locale, t } = useLocale()
 const c = (ru: string, en: string) => locale === 'ru' ? ru : en
 const { signIn } = useAuth()
 const [data,setData] = useState<SupportOverview|null>(null)
 const [error,setError] = useState(''), [identity,setIdentity] = useState(false)
 const [loading,setLoading] = useState(true), [busy,setBusy] = useState(false), [message,setMessage] = useState('')
 async function load() {
  setLoading(true); setError('')
  try { setData(await api<SupportOverview>('/api/support/appeals')); setIdentity(false) }
  catch(e) { const needsIdentity = e instanceof ApiError && e.code === 'SUPPORT_SESSION_REQUIRED'; setIdentity(needsIdentity); setError(needsIdentity ? '' : getErrorMessage(e)) }
  finally { setLoading(false) }
 }
 useEffect(()=>{void load()},[])
 async function verify(e: FormEvent<HTMLFormElement>) {
  e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setError('')
  try { await signIn(String(f.get('email')), String(f.get('password'))); await load() }
  catch(e) { if(e instanceof ApiError && e.code === 'USER_BLOCKED') await load(); else setError(getErrorMessage(e)) }
  finally { setBusy(false) }
 }
 async function send(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError('')
  try { await api('/api/support/appeals',{method:'POST',body:JSON.stringify({message})}); setMessage(''); await load() }
  catch(e) { setError(getErrorMessage(e)) }
  finally { setBusy(false) }
 }
 const pending = data?.appeals.some(a=>a.status==='OPEN')
 return <div className="settings-page support-page">
  <PageTitle eyebrow="MotoClub" title={blockedPage && data?.isBlocked !== false ? t('Аккаунт заблокирован') : c('Поддержка','Support')} description={c('Напишите администратору приложения. Ваши обращения и ответы сохраняются здесь.','Contact the application administrator. Your requests and replies are saved here.')} />
  {loading ? <LoadingState/> : identity ? <section className="panel settings-panel">
   <h2>{c('Подтвердите аккаунт','Verify your account')}</h2>
   <p>{c('Для обращения, в том числе при блокировке, введите email и пароль своего аккаунта.','To contact support, including when blocked, enter your account email and password.')}</p>
   <form className="form-grid support-identity" onSubmit={verify}>
    <label>Email<input type="email" name="email" autoComplete="username" maxLength={254} required disabled={busy}/></label>
    <label>{t('Пароль')}<PasswordInput name="password" autoComplete="current-password" maxLength={128} required disabled={busy}/></label>
    <div className="field-wide form-actions"><button className="button button-primary" disabled={busy}>{c('Открыть обращения','Open support requests')}</button><Link to="/login">{c('Войти через Google','Sign in with Google')}</Link></div>
   </form>
  </section> : data && <>
   {blockedPage && !data.isBlocked && <section className="panel settings-panel"><h2>{t('Аккаунт разблокирован')}</h2><p>{t('Вы можете снова войти в аккаунт.')}</p><Link className="button button-primary" to="/login">{t('Войти')}</Link></section>}
   {data.isBlocked && <section className="panel settings-panel"><h2>{t('Причина блокировки')}</h2><p className="support-text">{data.blockReason || t('Причина не указана')}</p><p>{c('Вы можете обжаловать блокировку через форму ниже.','You can appeal the block using the form below.')}</p></section>}
   <section className="panel settings-panel">
    <h2>{t('Обращение в поддержку')}</h2>
    {pending ? <p role="status">{t('Дождитесь ответа на предыдущее обращение')}</p> : <form className="support-form" onSubmit={send}>
     <label>{c('Опишите вопрос или проблему','Describe your question or problem')}<AutoTextarea value={message} onChange={e=>setMessage(e.target.value)} minLength={10} maxLength={3000} required disabled={busy}/></label>
     <p className="settings-note">{t('От 10 до 3000 символов. Не более трёх обращений за сутки.')}</p>
     <button className="button button-primary" disabled={busy}>{t(busy?'Отправляю…':'Отправить обращение')}</button>
    </form>}
   </section>
   <section className="panel settings-panel"><h2>{t('Мои обращения')}</h2>{!data.appeals.length && <p>{t('Обращений пока нет')}</p>}{data.appeals.map(a=><article className="support-request" key={a.id}><div className="support-request-heading"><strong>{t(a.status==='OPEN'?'Ожидает ответа':'Ответ получен')}</strong><time>{formatDate(a.createdAt)}</time></div><p className="support-text">{a.message}</p>{a.reply && <div className="support-reply"><strong>{t('Ответ поддержки')}</strong><p className="support-text">{a.reply}</p></div>}</article>)}</section>
  </>}
  {error && (!identity || !loading) && <ErrorState message={error} onRetry={identity?undefined:()=>void load()}/>}
  <div className="form-actions"><button className="button button-secondary" disabled={loading||busy} onClick={()=>void load()}>{t('Обновить')}</button>{blockedPage && <Link className="button button-secondary" to="/login">{t('Войти в другой аккаунт')}</Link>}</div>
 </div>
}
