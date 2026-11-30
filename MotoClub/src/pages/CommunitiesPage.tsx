import './entity-editor.css'
import './reference-social.css'
import Icon from '../shared/Icon'
import {API_URL} from '../shared/api'
import { useDebouncedValue } from './usePageResource'
import { t, useLocale, countLabel } from '../shared/i18n'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { type Community } from '../shared/types'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'

export default function CommunitiesPage() {
  useLocale()
  const { user } = useAuth()
  const [items, setItems] = useState<Community[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim())
  const load = useCallback(async () => { setLoading(true); setError(''); try { setItems((await api<{ communities: Community[] }>(`/api/communities?q=${encodeURIComponent(search)}&limit=200`)).communities) } catch (err) { setError(getErrorMessage(err)) } finally { setLoading(false) } }, [search])
  useEffect(() => { void load() }, [load])
  const filtered = items.filter((item) => `${item.name} ${item.city} ${item.description}`.toLowerCase().includes(query.toLowerCase()))
  return <>
    <div className="mc-social-heading"><PageTitle eyebrow={t("Сообщество")} title={t("Клубы и группы")} description={t("Находите райдеров рядом и присоединяйтесь к клубам по интересам.")} action={user && <Link className="button button-primary" to="/communities/new"><span aria-hidden="true">+</span>{t("Создать клуб")}</Link>}/></div>
    <div className="mc-social-toolbar"><label className="search-field"><span>{t("Поиск клубов")}</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Название или город")}/></label><span className="result-count mc-result-count">{countLabel(filtered.length, 'club')}</span></div>

    {error && <ErrorState message={error} onRetry={load}/>}
    {loading ? <LoadingState/> : filtered.length === 0 ? <EmptyState title={t("Клубы не найдены")} description={query ? t("Измените поисковый запрос.") : t("Создайте первый клуб для своего города.")}/> : <div className="card-grid mc-social-grid">{filtered.map((item) => <article className="panel community-card mc-community-card" key={item.id}><div className="mc-community-art" aria-hidden="true">{item.avatarUrl?<img src={`${API_URL}${item.avatarUrl}`} alt=""/>:<><Icon name="users" size={64}/><span>{item.name.slice(0, 2).toUpperCase()}</span></>}</div><div className="mc-card-body"><p className="eyebrow">{item.city || 'MotoClub'}</p><h2><Link to={`/communities/${item.id}`}>{item.name}</Link></h2><p>{item.description || t("Описание пока не добавлено.")}</p><div className="card-foot"><span>{countLabel(item._count?.members ?? 0, 'member')}</span><Link className="button button-secondary" to={`/communities/${item.id}`}>{t("Открыть клуб")}</Link></div></div></article>)}</div>}
  </>
}
