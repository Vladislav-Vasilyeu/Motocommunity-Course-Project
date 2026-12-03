import AutoTextarea from '../shared/AutoTextarea'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { getIntlLocale, useLocale } from '../shared/i18n'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'
import { clubText as c } from '../features/community/copy'
import '../features/admin/admin.css'
import { reportText as t, targetLabels, statusLabels } from '../features/reports/copy'
import type { Report, ReportAction, ReportStatus } from '../features/reports/types'
import AdminTargetPreview, { type AdminTargetType } from './AdminTargetPreview'
import AdminPagination from './AdminPagination'
import { usePageResource } from './usePageResource'
import '../features/reports/reports.css'

export default function ModerationPage() {
  useLocale()
  const { user, loading } = useAuth()
  if (loading) return <LoadingState/>
  if (user?.role !== 'ADMIN') return <EmptyState title={t('Недостаточно прав')} description={t('Этот раздел доступен только администраторам.')} action={!user && <Link className="button button-primary" to="/login">{t('Войти')}</Link>}/>
  return <ModerationQueue key={user.id} userId={user.id}/>
}

function ModerationQueue({ userId }: { userId: string }) {
  const [status, setStatus] = useState<ReportStatus | 'ALL'>('PENDING')
  const [page, setPage] = useState(1), [query, setQuery] = useState(''), [search, setSearch] = useState(''), [targetType, setTargetType] = useState('')
  const params = new URLSearchParams({ status, page: String(page), pageSize: '25', q: search, targetType })
  const resource = usePageResource<{ reports: Report[]; pagination: { total: number; totalPages: number } }>(`/api/moderation/reports?${params}`, userId)
  const previousPagination = useRef({ total: 0, totalPages: 1 })
  if (resource.data) previousPagination.current = resource.data.pagination
  const pagination = resource.data?.pagination ?? previousPagination.current
  const [saved, setSaved] = useState(false)
  return <div className="admin-workspace moderation-workspace" aria-busy={resource.loading}>
    <PageTitle eyebrow={t('Модерация')} title={t('Очередь жалоб')} description={t('Проверьте обращение и сохраните решение.')}/>
    <div className="report-filters">{(['PENDING', 'RESOLVED', 'DISMISSED', 'ALL'] as const).map(value => <button className="category-chip" key={value} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1); setSaved(false) }}>{t(value === 'ALL' ? 'Все' : statusLabels[value])}</button>)}</div>
    <form className="admin-filters moderation-search" onSubmit={event => { event.preventDefault(); setSearch(query.trim()); setPage(1) }}><label className="admin-search">{c('Поиск', 'Search')}<input value={query} maxLength={100} onChange={event => setQuery(event.target.value)} /></label><label>{c('Тип объекта', 'Target type')}<select value={targetType} onChange={event => { setTargetType(event.target.value); setPage(1) }}><option value="">{c('Все', 'All')}</option>{Object.entries(targetLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label><button className="button button-primary" disabled={resource.loading}>{c('Найти', 'Search')}</button></form>
    {resource.data && <p className="admin-results" role="status">{c('Найдено', 'Found')}: {resource.data.pagination.total}</p>}
    {saved && <p role="status" className="report-feedback">{t('Решение сохранено.')}</p>}
    {resource.loading ? <LoadingState/> : resource.error ? <ErrorState message={resource.error} onRetry={resource.reload}/> : !resource.data?.reports.length ? <EmptyState title={t('Нет жалоб')} description={t('В выбранном статусе пока нет обращений.')}/> : <ul className="report-list">{resource.data.reports.map(report => <ReviewCard key={report.id} report={report} onSaved={() => { setSaved(true); if (page > 1 && resource.data?.reports.length === 1) setPage(page - 1); else resource.reload() }}/>)}</ul>}
    <AdminPagination page={page} totalPages={pagination.totalPages} loading={resource.loading} onChange={setPage} />
  </div>
}

function ReviewCard({ report, onSaved }: { report: Report; onSaved: () => void }) {
  const userIsAdmin = useAuth().user?.role === 'ADMIN'
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function review(action: ReportAction) {
    if (busy) return
    if (action === 'DELETE_TARGET' && !window.confirm(t('Удалить этот объект? Для сообщества также удалятся его публикации. Действие нельзя отменить.'))) return
    setBusy(true); setError('')
    try {
      await api(`/api/moderation/reports/${encodeURIComponent(report.id)}`, { method: 'PATCH', body: JSON.stringify({ action, note }) })
      onSaved()
    } catch (cause) { setError(getErrorMessage(cause)) } finally { setBusy(false) }
  }
  const previewType: AdminTargetType = report.targetType === 'COMMUNITY' ? 'communities' : report.targetType === 'USER' ? 'users' : report.targetType === 'LISTING' ? 'listings' : report.targetType === 'COMMENT' ? 'comments' : 'posts'
  const targetId = encodeURIComponent(report.targetId)
  const targetLink = report.targetType === 'COMMUNITY' ? `/communities/${targetId}` : report.targetType === 'USER' ? `/profile/${targetId}` : report.targetType === 'POST' ? `/posts/${targetId}` : report.targetType === 'COMMENT' ? report.targetPostId ? `/posts/${encodeURIComponent(report.targetPostId)}#comment-${targetId}` : null : `/market?q=${encodeURIComponent(report.targetTitle)}`
  return <li className="panel report-card">
    <div className="report-card-heading"><h2>{t(targetLabels[report.targetType])} · {report.targetTitle}</h2>
    <span className="status-pill">{t(statusLabels[report.status])}</span></div>
    <p>{report.reason}</p>
    <p className="report-meta">{t('Отправитель')}: {report.reporter?.displayName} · <time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleString(getIntlLocale())}</time></p>
    <p className="report-meta">ID: {report.targetId}</p>
    {userIsAdmin ? <AdminTargetPreview type={previewType} id={report.targetId} /> : targetLink && <Link to={targetLink}>{t('Открыть объект')}</Link>}
    {report.status === 'PENDING' ? <details className="report-review"><summary>{c('Принять решение', 'Review report')}</summary>
      <label>{t('Комментарий модератора')}<AutoTextarea value={note} onChange={event => setNote(event.target.value)} maxLength={1000} disabled={busy}/></label>
      {error && <ErrorState message={error}/>}
      <div className="report-actions">
        <button className="button button-primary" disabled={busy} onClick={() => void review('RESOLVE')}>{t(busy ? 'Сохраняю…' : 'Решить')}</button>
        <button className="button button-secondary" disabled={busy} onClick={() => void review('DISMISS')}>{t('Отклонить')}</button>
        {report.targetType !== 'USER' && (report.targetType !== 'COMMUNITY' || userIsAdmin) && <button className="button button-quiet" disabled={busy} onClick={() => void review('DELETE_TARGET')}>{t('Удалить объект')}</button>}
      </div>
    </details> : report.note && <p>{t('Комментарий модератора')}: {report.note}</p>}
  </li>
}
