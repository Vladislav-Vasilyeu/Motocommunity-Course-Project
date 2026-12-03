import { confirmAction } from '../shared/confirm'
import { t, useLocale, countLabel, getIntlLocale } from '../shared/i18n'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { type Trip } from '../shared/types'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'

type Participant = { user: { id: string; displayName: string } }

// Keep upcoming rides visible before the archive without hiding older trips.
function orderTrips(items: Trip[]) {
  const now = Date.now()
  return [...items].sort((a, b) => {
    const first = new Date(a.startsAt).getTime(), second = new Date(b.startsAt).getTime()
    const firstUpcoming = first >= now, secondUpcoming = second >= now
    if (firstUpcoming !== secondUpcoming) return firstUpcoming ? -1 : 1
    return firstUpcoming ? first - second : second - first
  })
}

function Participants({ trip, canManage, onCountChange }: { trip: Trip; canManage: boolean; onCountChange: () => void }) {
  useLocale()
  const [participants, setParticipants] = useState<Participant[] | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function load() {
    setError(''); setPending(true)
    try { setParticipants((await api<{ participants: Participant[] }>(`/api/trips/${trip.id}/participants`)).participants) }
    catch (err) { setError(getErrorMessage(err)) }
    finally { setPending(false) }
  }
  async function remove(person: Participant) {
    if (!await confirmAction(t("Исключить участника «{p0}» из поездки?", { p0: person.user.displayName }))) return
    setPending(true); setError('')
    try {
      await api(`/api/trips/${trip.id}/participants/${person.user.id}`, { method: 'DELETE' })
      setParticipants(items => items?.filter(item => item.user.id !== person.user.id) ?? [])
      onCountChange()
    } catch (err) { setError(getErrorMessage(err)) }
    finally { setPending(false) }
  }
  return <details className="trip-participants" onToggle={event => { if (event.currentTarget.open) void load() }}>
    <summary>{t("Участники")}</summary>
    {error && <ErrorState message={error} onRetry={load}/>}
    {pending && <p role="status">{t("Обновляем список…")}</p>}
    {participants?.length === 0 && <p>{t("К поездке пока никто не присоединился.")}</p>}
    {participants && participants.length > 0 && <ul>{participants.map(person => <li key={person.user.id}>
      <span>{person.user.displayName}</span>
      {canManage && <button type="button" className="button button-danger-quiet" disabled={pending} onClick={() => void remove(person)}>{t("Исключить")}</button>}
    </li>)}</ul>}
  </details>
}

export default function TripsPage() {
  useLocale()
  const { user } = useAuth(); const navigate = useNavigate()
  const [trips, setTrips] = useState<Trip[]>([]); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  const load = useCallback(async () => { setLoading(true); setError(''); try { setTrips(orderTrips((await api<{ trips: Trip[] }>('/api/trips')).trips)) } catch (err) { setError(getErrorMessage(err)) } finally { setLoading(false) } }, [])
  useEffect(() => { void load() }, [load])
  async function toggleParticipation(trip: Trip) { if (!user) { navigate('/login'); return }; setBusy(true); try { const joining = !trip.isJoined; await api(`/api/trips/${trip.id}${joining ? '/join' : '/membership'}`, { method: joining ? 'POST' : 'DELETE' }); setTrips((items) => items.map((item) => item.id === trip.id ? { ...item, isJoined: joining, _count: { participants: Math.max(0, (item._count?.participants ?? 0) + (joining ? 1 : -1)) } } : item)) } catch (err) { setError(getErrorMessage(err)) } finally { setBusy(false) } }

  return <>
    <PageTitle eyebrow={t("Планы на дорогу")} title={t("Совместные поездки")} description={t("Создавайте поездки с точками старта и финиша и присоединяйтесь к другим райдерам.")}/>
    {user&&<div className="mc-trip-create"><Link className="button button-primary" to="/travel/trips/new">{t("Создать поездку")}</Link></div>}
    {error && <ErrorState message={error} onRetry={load}/>}
    {loading ? <LoadingState/> : trips.length === 0 ? <EmptyState title={t("Пока нет запланированных поездок")} description={t("Создайте первую поездку или вернитесь позже.")}/> : <div className="card-grid">{trips.map((trip) => <article className="panel trip-card" key={trip.id}><p className="eyebrow">{new Date(trip.startsAt).toLocaleString(getIntlLocale(), { dateStyle: 'medium', timeStyle: 'short' })}</p><h2>{trip.title}</h2><p>{trip.description}</p><ol className="waypoint-list">{trip.waypoints.map((point) => <li key={point.id}><span>{point.label || `${point.latitude}, ${point.longitude}`}</span><small>{Number(point.latitude).toFixed(3)}, {Number(point.longitude).toFixed(3)}</small></li>)}</ol><div className="card-foot"><span>{t("Организатор:")}{' '}{trip.organizer.displayName} · {countLabel(trip._count?.participants ?? 0, 'member')}</span>{trip.organizer.id === user?.id ? <span className="status-pill">{t("Вы организатор")}</span> : <button className={trip.isJoined ? 'button button-secondary' : 'button button-primary'} onClick={() => void toggleParticipation(trip)} disabled={busy}>{trip.isJoined ? t("Покинуть поездку") : t("Присоединиться")}</button>}</div>
    <div className="card-actions">{trip.organizer.id===user?.id&&<Link className="button button-quiet" to={`/travel/trips/${trip.id}/edit`}>{t("Редактировать")}</Link>}<Link className="button button-secondary" to={`/map?trip=${encodeURIComponent(trip.id)}`}>{t("Маршрут на карте")}</Link>{user && user.id !== trip.organizer.id && <Link className="button button-quiet" to={`/messages/${trip.organizer.id}`}>{t("Написать организатору")}</Link>}</div>
    <Participants key={`${trip.id}-${trip.isJoined}`} trip={trip} canManage={trip.organizer.id === user?.id} onCountChange={() => setTrips(items => items.map(item => item.id === trip.id ? { ...item, _count: { participants: Math.max(0, (item._count?.participants ?? 0) - 1) } } : item))}/>
    </article>)}</div>}
    <p className="page-note">{t("Метки поездок можно посмотреть на")}{' '}<Link to="/map">{t("карте")}</Link>.</p>
  </>
}
