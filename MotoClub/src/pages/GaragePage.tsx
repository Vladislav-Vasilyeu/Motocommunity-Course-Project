import { confirmAction } from '../shared/confirm'
import { MediaGallery } from '../features/media/MediaUploader'
import Icon from '../shared/Icon'
import './reference-account.css'
import './compact-cards.css'
import { t, useLocale, getIntlLocale } from '../shared/i18n'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { type Motorcycle } from '../shared/types'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'

export default function GaragePage() {
  useLocale()
  const { user, loading: authLoading } = useAuth(); const [items, setItems] = useState<Motorcycle[]>([]); const [loading, setLoading] = useState(false); const [error, setError] = useState('')
  const load = useCallback(async () => { if (!user) return; setLoading(true); setError(''); try { setItems((await api<{ motorcycles: Motorcycle[] }>('/api/motorcycles')).motorcycles) } catch (err) { setError(getErrorMessage(err)) } finally { setLoading(false) } }, [user])
  useEffect(() => { void load() }, [load])
  async function remove(bike: Motorcycle) { if (!await confirmAction(t("Удалить {p0} {p1} из гаража?", { p0: bike.make, p1: bike.model }))) return; try { await api(`/api/motorcycles/${bike.id}`, { method: 'DELETE' }); setItems((list) => list.filter((item) => item.id !== bike.id)) } catch (err) { setError(getErrorMessage(err)) } }
  if (authLoading) return <LoadingState label={t("Проверяю вход…")}/>
  return <div className="mc-account-page mc-garage-page"><PageTitle eyebrow={t("Личное")} title={t("Мой гараж")} description={t("Храните список своей техники в одном месте.")} action={user && <Link className="button button-primary" to="/garage/new">{t("Добавить мотоцикл")}</Link>}/>{!user ? <div className="panel callout">{t("Войдите, чтобы открыть свой гараж.")}{' '}<Link to="/login">{t("Войти")}</Link></div> : <>

    {error && <ErrorState message={error} onRetry={load}/>}{loading ? <LoadingState/> : items.length === 0 ? <EmptyState title={t("В гараже пока пусто")} description={t("Добавьте свой первый мотоцикл.")}/> : <div className="card-grid mc-vehicle-grid">{items.map((bike) => <article className="panel bike-card mc-vehicle-card" key={bike.id}>{bike.media?.length?<MediaGallery items={bike.media}/>:<div className="mc-vehicle-art" aria-hidden="true"><Icon name="bike" size={100}/></div>}<div className="mc-vehicle-copy"><p className="eyebrow">{bike.year || t("Год не указан")}</p><h2>{bike.make} {bike.model}</h2><p>{bike.mileage ? t("{p0} км", { p0: bike.mileage.toLocaleString(getIntlLocale()) }) : t("Пробег не указан")}</p><div className="card-actions"><Link className="button button-secondary" to={`/garage/${encodeURIComponent(bike.id)}/maintenance`} aria-label={t("Журнал обслуживания {p0} {p1}", { p0: bike.make, p1: bike.model })}>{t("Журнал обслуживания")}</Link><Link className="button button-quiet" to={`/garage/${bike.id}/edit`}>{t("Изменить")}</Link><button className="button button-danger-quiet" onClick={() => void remove(bike)}>{t("Удалить")}</button></div></div></article>)}</div>}
  </>}</div>
}
