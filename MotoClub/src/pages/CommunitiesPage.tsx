import './entity-editor.css'
import './reference-social.css'
import './community-list.css'
import Icon from '../shared/Icon'
import { API_URL } from '../shared/api'
import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useRealtimeEvent } from '../features/realtime/useRealtimeEvent'
import { useAuth } from '../features/auth/AuthProvider'
import { clubText as c } from '../features/community/copy'
import { countLabel, useLocale } from '../shared/i18n'
import type { Community } from '../shared/types'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'
import { useDebouncedValue, usePageResource } from './usePageResource'

type Club = Community & { isOwner: boolean; membershipStatus: 'ACTIVE' | 'PENDING' | 'DECLINED' | 'BANNED' | null }
type ClubList = { communities: Club[]; total: number; hasMore: boolean; offset: number; limit: number }
type Scope = 'owned' | 'joined' | 'pending' | 'discover'
const PAGE_SIZE = 12

function ClubCards({ items, discover }: { items: Club[]; discover: boolean }) {
  const location = useLocation()
  const listState = { clubListSearch: location.search }
  return <div className="card-grid mc-social-grid">{items.map(item => {
    const pending = item.membershipStatus === 'PENDING'
    const banned = item.membershipStatus === 'BANNED'
    return <article className="panel community-card mc-community-card" key={item.id}>
      <div className="mc-community-art" aria-hidden="true">{item.avatarUrl ? <img src={`${API_URL}${item.avatarUrl}`} alt=""/> : <><Icon name="users" size={64}/><span>{item.name.slice(0, 2).toUpperCase()}</span></>}</div>
      <div className="mc-card-body"><p className="eyebrow">{item.city || 'MotoClub'}</p><h3><Link to={`/communities/${item.id}`} state={listState}>{item.name}</Link></h3><p>{item.description || c('Описание пока не добавлено.', 'No description yet.')}</p>
        {pending && <p className="community-list-status" role="status">{c('Заявка на рассмотрении', 'Application pending')}</p>}
        {discover && banned && <p className="community-list-status">{c('Вы заблокированы в этом клубе', 'You are banned from this club')}</p>}
        {discover && item.membershipStatus === 'DECLINED' && <p className="community-list-status">{c('Заявка отклонена. Можно подать повторно.', 'Application declined. You can apply again.')}</p>}
        <div className="card-foot"><span>{countLabel(item._count?.members ?? 0, 'member')}</span><Link className="button button-secondary" to={`/communities/${item.id}`} state={listState}>{pending ? c('Открыть заявку', 'View application') : discover && !banned ? c('Подать заявку', 'Apply to join') : c('Открыть клуб', 'Open club')}</Link></div>
      </div>
    </article>
  })}</div>
}

function useClubList(scope: Scope, search: string, userId: string, offset: number) {
  const resource = usePageResource<ClubList>(`/api/communities?scope=${scope}&q=${encodeURIComponent(search)}&limit=${PAGE_SIZE}&offset=${offset}`, userId)
  useRealtimeEvent('notification', resource.reload)
  useRealtimeEvent('realtime:refresh', resource.refresh)
  useEffect(() => {
    window.addEventListener('focus', resource.reload)
    return () => window.removeEventListener('focus', resource.reload)
  }, [resource.reload])
  return resource
}

function Pagination({ data, onPage }: { data: ClubList; onPage: (offset: number) => void }) {
  if (!data.offset && !data.hasMore) return null
  return <nav className="community-list-pagination" aria-label={c('Страницы списка клубов', 'Club list pages')}>
    <button className="button button-secondary" disabled={!data.offset} onClick={() => onPage(Math.max(0, data.offset - PAGE_SIZE))}>{c('Назад', 'Previous')}</button>
    <span>{c('Страница', 'Page')} {Math.floor(data.offset / PAGE_SIZE) + 1}</span>
    <button className="button button-secondary" disabled={!data.hasMore} onClick={() => onPage(data.offset + PAGE_SIZE)}>{c('Далее', 'Next')}</button>
  </nav>
}

function ListResult({ resource, search, discover = false, pending = false, onPage }: { resource: ReturnType<typeof useClubList>; search: string; discover?: boolean; pending?: boolean; onPage: (offset: number) => void }) {
  if (resource.loading) return <LoadingState/>
  if (resource.error) return <ErrorState message={resource.error} onRetry={resource.reload}/>
  if (!resource.data) return null
  const data = resource.data
  return <>{!data.communities.length ? <EmptyState title={search ? c('Клубы не найдены', 'No clubs found') : pending ? c('Нет заявок на рассмотрении', 'No pending applications') : c('В этом списке пока нет клубов', 'No clubs in this list yet')} description={search ? c('Измените поисковый запрос.', 'Try another search.') : pending ? c('Здесь будут клубы, в которых вы ожидаете принятия. Найдите клуб и подайте заявку.', 'Clubs where you are awaiting acceptance will appear here. Find a club and apply.') : discover ? c('Здесь появятся клубы, в которые можно подать заявку.', 'Clubs you can apply to will appear here.') : c('Найдите клуб по интересам или создайте свой.', 'Find a club for your interests or create your own.')}/> : <ClubCards items={data.communities} discover={discover}/>}
    <Pagination data={data} onPage={onPage}/></>
}

function PersonalClubs({ search, userId }: { search: string; userId: string }) {
  const [ownedOffset, setOwnedOffset] = useState(0)
  const [joinedOffset, setJoinedOffset] = useState(0)
  const [pendingOffset, setPendingOffset] = useState(0)
  const owned = useClubList('owned', search, userId, ownedOffset)
  const joined = useClubList('joined', search, userId, joinedOffset)
  const pending = useClubList('pending', search, userId, pendingOffset)
  return <>{(['owned', 'joined', 'pending'] as const).map(scope => {
    const resource = scope === 'owned' ? owned : scope === 'joined' ? joined : pending
    return <section className="community-list-section" key={scope} aria-labelledby={`clubs-${scope}`}><div className="community-list-section-heading"><h2 id={`clubs-${scope}`}>{scope === 'owned' ? c('Мои клубы', 'My clubs') : scope === 'joined' ? c('Я участник', 'Clubs I joined') : c('Мои заявки', 'My applications')}</h2>{resource.data && <span>{countLabel(resource.data.total, 'club')}</span>}</div><ListResult resource={resource} search={search} pending={scope === 'pending'} onPage={scope === 'owned' ? setOwnedOffset : scope === 'joined' ? setJoinedOffset : setPendingOffset}/></section>
  })}</>
}

function DiscoverClubs({ search, userId }: { search: string; userId: string }) {
  const [offset, setOffset] = useState(0)
  const resource = useClubList('discover', search, userId, offset)
  return <section className="community-list-section" aria-labelledby="clubs-discover"><div className="community-list-section-heading"><h2 id="clubs-discover">{c('Каталог клубов', 'Club directory')}</h2>{resource.data && <span>{countLabel(resource.data.total, 'club')}</span>}</div><ListResult resource={resource} search={search} discover onPage={setOffset}/></section>
}

export default function CommunitiesPage() {
  useLocale()
  const { user, loading } = useAuth()
  const [params, setParams] = useSearchParams()
  const discover = params.get('view') === 'discover' || !user
  const query = params.get('q') ?? ''
  const setQuery = (value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set('q', value)
    else next.delete('q')
    setParams(next, { replace: true })
  }
  const search = useDebouncedValue(query.trim())
  return <div className="community-list-page">
    <div className="mc-social-heading"><PageTitle eyebrow={c('Сообщество', 'Community')} title={discover ? c('Найти клуб', 'Find a club') : c('Клубы', 'Clubs')} description={discover ? c('Найдите клуб по интересам. Участником вы станете после одобрения заявки.', 'Find a club for your interests. Membership starts when your application is approved.') : c('Ваши клубы, участие и заявки, ожидающие принятия.', 'Your clubs, memberships and applications awaiting acceptance.')} action={user && <div className="community-list-actions"><Link className={`button ${discover ? 'button-secondary' : 'button-primary'}`} to={discover ? '/communities' : '/communities?view=discover'}>{discover ? c('К моим клубам', 'Back to my clubs') : c('Найти клуб', 'Find a club')}</Link><Link className="button button-secondary" to="/communities/new">{c('Создать клуб', 'Create club')}</Link></div>}/></div>
    {!loading && !user && <div className="panel community-list-login"><p>{c('Войдите, чтобы видеть свои клубы и подавать заявки на вступление.', 'Sign in to see your clubs and apply to join.')}</p><Link className="button button-primary" to="/login">{c('Войти', 'Sign in')}</Link></div>}
    <div className="mc-social-toolbar community-list-search"><label className="search-field"><span>{c('Поиск клубов', 'Search clubs')}</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={c('Название или город', 'Name or city')}/></label></div>
    {loading ? <LoadingState/> : discover ? <DiscoverClubs key={`discover:${user?.id ?? ''}:${search}`} userId={user?.id ?? ''} search={search}/> : <PersonalClubs key={`personal:${user!.id}:${search}`} userId={user!.id} search={search}/>}
  </div>
}
