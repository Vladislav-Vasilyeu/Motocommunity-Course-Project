import { t, useLocale, countLabel } from '../shared/i18n'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import type { CommunityRoute } from '../shared/types'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'
import { useDebouncedValue, usePageResource } from './usePageResource'
import './routes-messages.css'

export default function RoutesPage() {
  useLocale()
  const { user, loading: authLoading } = useAuth()
  const [query, setQuery] = useState('')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const search = useDebouncedValue(query.trim())
  const params = new URLSearchParams()
  if (search) params.set('q', search)
  if (favoritesOnly) params.set('favorite', 'true')
  const resource = usePageResource<{ routes: CommunityRoute[] }>(authLoading || (favoritesOnly && !user) ? null : `/api/routes?${params}`, user?.id)

  return <div className="route-feature">
    <PageTitle eyebrow={t("Дороги сообщества")} title={t("Маршруты")} description={t("Найдите направление для следующего выезда или поделитесь своим.")} action={user ? <Link className="button button-primary" to="/travel/routes/new">{t("Создать маршрут")}</Link> : <Link className="button button-primary" to="/login">{t("Войти для создания")}</Link>} />
    <div className="feature-links"><Link to="/trips">{t("Совместные поездки")}</Link><Link to="/map">{t("Карта и полезные места")}</Link></div>
    <div className="route-search panel"><label>{t("Поиск маршрутов")}<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Название или описание")} type="search"/></label><label className="route-favorite-filter"><input type="checkbox" checked={favoritesOnly} onChange={(event) => setFavoritesOnly(event.target.checked)}/>{t("Только избранные")}</label></div>
    {authLoading || resource.loading ? <LoadingState/> : favoritesOnly && !user ? <EmptyState title={t("Ваши сохранённые маршруты")} description={t("Войдите, чтобы увидеть избранное.")} action={<Link className="button button-primary" to="/login">{t("Войти")}</Link>}/> : resource.error ? <ErrorState message={resource.error} onRetry={resource.reload}/> : !resource.data?.routes.length ? <EmptyState title={search ? t("Маршруты не найдены") : favoritesOnly ? t("В избранном пока пусто") : t("Пока нет маршрутов")} description={search ? t("Попробуйте другое название.") : t("Сохраните понравившийся маршрут или создайте свой.")}/> : <div className="route-grid">{resource.data.routes.map((route) => <article className="panel route-card" key={route.id}><div className="route-card-top"><span className="eyebrow">{countLabel(route.waypoints.length, 'waypoint')}</span>{route.isFavorite && <span className="route-saved">{t("В избранном")}</span>}</div><h2><Link to={`/routes/${route.id}`}>{route.title}</Link></h2><p className="route-description">{route.description || t("Автор пока не добавил описание.")}</p><ol className="route-preview-points">{route.waypoints.slice(0, 3).map((point) => <li key={point.id}>{point.title}</li>)}</ol>{route.waypoints.length > 3 && <p className="feature-muted">{t("И ещё")}{' '}{countLabel(route.waypoints.length - 3, 'waypoint')}</p>}<div className="feature-actions"><span className="feature-muted">{route.author.displayName}</span><Link className="button button-secondary" to={`/routes/${route.id}`}>{t("Открыть маршрут")}</Link></div></article>)}</div>}
  </div>
}
