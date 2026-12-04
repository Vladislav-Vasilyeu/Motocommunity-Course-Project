import './reference-social.css'
import './compact-cards.css'
import Icon from '../shared/Icon'
import ReportButton from '../features/reports/ReportButton'
import { MediaGallery } from '../features/media/MediaUploader'
import { t, useLocale, formatCurrency } from '../shared/i18n'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { confirmAction } from '../shared/confirm'
import { marketText as m } from './market-copy'
import { type Listing } from '../shared/types'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'

const categories = ['Все категории', 'Мотоциклы', 'Экипировка', 'Запчасти', 'Аксессуары']

type MarketListing = Listing & { isFavorite?: boolean }

export default function MarketPage() {
  useLocale()
  const { user, loading } = useAuth()
  const [params, setParams] = useSearchParams()
  const mode: MarketMode = params.get('view') === 'mine' ? 'mine' : params.get('favorites') === '1' ? 'favorites' : 'all'
  if (loading) return <LoadingState/>
  return <MarketCatalog key={user?.id ?? 'guest'} initialQuery={params.get('q') ?? ''} mode={mode} setMode={value => { const next = new URLSearchParams(params); next.delete('favorites'); next.delete('view'); if(value === 'favorites') next.set('favorites','1'); if(value === 'mine') next.set('view','mine'); setParams(next) }}/>
}

type MarketMode = 'all' | 'favorites' | 'mine'

function MarketCatalog({ mode, setMode, initialQuery }: { initialQuery: string; mode: MarketMode; setMode: (value: MarketMode) => void }) {
  const favorites = mode === 'favorites'
  const mine = mode === 'mine'
  useLocale()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [favoriteBusy, setFavoriteBusy] = useState(false)
  const [listings, setListings] = useState<MarketListing[]>([]); const [query, setQuery] = useState(initialQuery); const [category, setCategory] = useState('Все категории')
  useEffect(() => setQuery(initialQuery), [initialQuery])
  const loadVersion = useRef(0)
  const context = `${user?.id}:${mode}:${query}:${category}`
  const currentContext = useRef(context)
  currentContext.current = context
  const [loadFailed, setLoadFailed] = useState(false)
  const [loading, setLoading] = useState(true); const [error, setError] = useState('')
  const load = useCallback(async (signal?: AbortSignal) => {
    const version = ++loadVersion.current
    setLoading(true); setLoadFailed(false); setError('')
    try {
      const filters = new URLSearchParams()
      if (query.trim()) filters.set('q', query.trim())
      if (category !== 'Все категории') filters.set('category', category)
      if (mine) filters.set('mine', '1')
      const path = favorites ? '/api/listings/favorites' : '/api/listings'
      const data = await api<{ listings: MarketListing[] }>(`${path}?${filters}`, { signal })
      if (!signal?.aborted && version === loadVersion.current) setListings(data.listings)
    } catch (cause) { if (!signal?.aborted && version === loadVersion.current) { setListings([]); setLoadFailed(true); setError(getErrorMessage(cause)) } }
    finally { if (!signal?.aborted && version === loadVersion.current) setLoading(false) }
  }, [category, query, favorites, mine])
  useEffect(() => {
    if ((favorites || mine) && !user) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => void load(controller.signal), 280)
    return () => { clearTimeout(timer); controller.abort() }
  }, [load, favorites, mine, user])

  async function toggleFavorite(listing: MarketListing) {
    if (!user) { navigate('/login'); return }
    if (favoriteBusy) return
    const adding = !favorites && !listing.isFavorite
    const requestContext = context
    setFavoriteBusy(true)
    setError('')
    try {
      await api(`/api/listings/${encodeURIComponent(listing.id)}/favorite`, { method: adding ? 'PUT' : 'DELETE' })
      if (currentContext.current === requestContext) setListings(items => favorites ? items.filter(item => item.id !== listing.id) : items.map(item => item.id === listing.id ? { ...item, isFavorite: adding } : item))
    } catch (cause) { setError(getErrorMessage(cause)) }
    finally { setFavoriteBusy(false) }
  }

  async function closeListing(listing: Listing) {
    const requestContext = context
    try { await api(`/api/listings/${listing.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'CLOSED' }) }); if (currentContext.current === requestContext) setListings((items) => mine ? items.map(item => item.id === listing.id ? { ...item, status: 'CLOSED' } : item) : items.filter((item) => item.id !== listing.id)) }
    catch (err) { setError(getErrorMessage(err)) }
  }
  async function deleteListing(listing: Listing) {
    if (!await confirmAction(t("Удалить объявление?"), { danger: true })) return
    const requestContext = context
    try { await api(`/api/listings/${listing.id}`, { method: 'DELETE' }); if (currentContext.current === requestContext) setListings((items) => items.filter((item) => item.id !== listing.id)) }
    catch (err) { setError(getErrorMessage(err)) }
  }

  if ((favorites || mine) && !user) return <EmptyState title={mine ? m("Мои объявления") : t("Избранное")} description={t("Войдите, чтобы увидеть сохранённые объявления.")} action={<Link className="button button-primary" to="/login">{t("Войти")}</Link>}/>
  return <>
    <div className="mc-social-heading"><PageTitle eyebrow={t("Объявления райдеров")} title={t("Мотобарахолка")} description={t("Ищите мотоциклы, экипировку и запчасти по названию и городу.")} action={user && <Link className="button button-primary" to="/market/new"><span aria-hidden="true">+</span>{t("Разместить объявление")}</Link>}/></div>
    <section className="panel market-controls mc-market-filters"><label className="search-field"><span>{t("Поиск")}</span><input maxLength={120} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Например, шлем или Минск")}/></label><label className="search-field"><span>{t("Категория")}</span><select value={category} onChange={event => setCategory(event.target.value)}>{categories.map(item => <option key={item} value={item}>{t(item)}</option>)}</select></label></section>
    <div className="personal-filters mc-market-tabs" aria-label={t("Раздел маркета")}>{([{ label: t("Все объявления"), value: "all" }, { label: t("Избранное"), value: "favorites" }, ...(user ? [{ label: m("Мои объявления"), value: "mine" }] : [])] as {label:string;value:MarketMode}[]).map(({ label, value }) => <button key={value} className="category-chip" type="button" aria-pressed={value === mode} onClick={() => { if (value !== mode) { setLoading(true); setMode(value) } }}>{label}</button>)}</div>

    {error && <ErrorState message={error} onRetry={() => void load()}/>}
    {loading ? <LoadingState/> : loadFailed ? null : listings.length === 0 ? <EmptyState title={mine ? m("У вас пока нет объявлений") : favorites ? t("Нет сохранённых объявлений") : t("Объявлений не найдено")} description={favorites ? t("Сохраняйте объявления из маркета, чтобы вернуться к ним позже.") : t("Попробуйте другой запрос или категорию.")}/> : <div className="card-grid listing-grid mc-social-grid">{listings.map((listing) => <article className="panel listing-card mc-listing-card" key={listing.id}>{listing.media?.length ? <MediaGallery items={listing.media}/> : <div className="mc-listing-art" aria-hidden="true"><Icon name={listing.category === 'Мотоциклы' ? 'bike' : 'listing'} size={90}/></div>}<div className="mc-card-body"><div className="listing-top"><span className="eyebrow">{t(listing.category)}</span><span className="listing-state">{listing.status === 'CLOSED' ? t("Закрыто") : listing.condition === 'new' ? t("Новое") : listing.condition === 'used' ? t("С пробегом") : t("На запчасти")}</span></div><h2>{listing.title}</h2><strong className="listing-price">{formatCurrency(Number(listing.price))}</strong><p>{listing.description || t("Описание не добавлено.")}</p><div className="listing-meta"><span>{listing.city || listing.seller.profile?.city || t("Беларусь")}</span><span>{t("Продавец:")}{' '}{listing.seller.displayName}</span></div><div className="card-actions mc-listing-actions">{user?.id !== listing.seller.id && <Link className="button button-primary" to={user ? `/messages/${listing.seller.id}` : '/login'}>{t("Написать продавцу")}</Link>}<button type="button" className="button button-secondary mc-favorite-button" aria-label={favorites || listing.isFavorite ? t("Убрать из избранного") : t("Сохранить в избранное")} title={favorites || listing.isFavorite ? t("Убрать из избранного") : t("Сохранить в избранное")} aria-pressed={Boolean(favorites || listing.isFavorite)} disabled={favoriteBusy} onClick={() => void toggleFavorite(listing)}><Icon name="star"/></button>{user && user.id !== listing.seller.id && <ReportButton targetType="LISTING" targetId={listing.id}/>}</div>{user?.id === listing.seller.id && <div className="card-actions"><Link className="button button-quiet" to={`/market/${listing.id}/edit`}>{t("Изменить")}</Link>{listing.status !== "CLOSED" && <button className="button button-quiet" onClick={() => void closeListing(listing)}>{t("Закрыть")}</button>}<button className="button button-danger-quiet" onClick={() => void deleteListing(listing)}>{t("Удалить")}</button></div>}</div></article>)}</div>}
  </>
}
