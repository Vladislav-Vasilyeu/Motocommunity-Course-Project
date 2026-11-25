import MediaUploader, { MediaGallery, type MediaItem } from '../features/media/MediaUploader'
import Icon from '../shared/Icon'
import MakeModelFields, { type MakeModelValue } from '../features/garage/MakeModelFields'
import './reference-account.css'
import { t, useLocale, getIntlLocale } from '../shared/i18n'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { api, getErrorMessage } from '../shared/api'
import { formObject, type Motorcycle } from '../shared/types'
import { EmptyState, ErrorState, LoadingState, PageTitle } from '../shared/ui'

export default function GaragePage() {
  useLocale()
  const [media,setMedia]=useState<MediaItem[]>([])
  const [uploading,setUploading]=useState(false)
  const [makeModel, setMakeModel] = useState<MakeModelValue>({ make: '', model: '' })
  const [formVersion, setFormVersion] = useState(0)
  function resetCreator() { setEditing(null); setMakeModel({ make: '', model: '' }); setMedia([]); setFormVersion(version => version + 1) }
  const creator = useRef<HTMLDetailsElement>(null)
  function openCreator() { requestAnimationFrame(() => { if (creator.current) { creator.current.open = true; creator.current.scrollIntoView({ block: 'center' }); creator.current.querySelector<HTMLSelectElement>('select')?.focus() } }) }
  const { user, loading: authLoading } = useAuth(); const [items, setItems] = useState<Motorcycle[]>([]); const [loading, setLoading] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [editing, setEditing] = useState<Motorcycle | null>(null)
  const load = useCallback(async () => { if (!user) return; setLoading(true); setError(''); try { setItems((await api<{ motorcycles: Motorcycle[] }>('/api/motorcycles')).motorcycles) } catch (err) { setError(getErrorMessage(err)) } finally { setLoading(false) } }, [user])
  useEffect(() => { void load() }, [load])
  async function save(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (!user) return; setBusy(true); setError(''); const form = event.currentTarget; try { const result = editing ? await api<{ motorcycle: Motorcycle }>(`/api/motorcycles/${editing.id}`, { method: 'PATCH', body: JSON.stringify({...formObject(form),...makeModel,mediaIds:media.map(asset=>asset.id)}) }) : await api<{ motorcycle: Motorcycle }>('/api/motorcycles', { method: 'POST', body: JSON.stringify({...formObject(form),...makeModel,mediaIds:media.map(asset=>asset.id)}) }); setItems((list) => editing ? list.map((bike) => bike.id === editing.id ? result.motorcycle : bike) : [result.motorcycle, ...list]); form.reset(); resetCreator() } catch (err) { setError(getErrorMessage(err)) } finally { setBusy(false) } }
  async function remove(bike: Motorcycle) { if (!window.confirm(t("Удалить {p0} {p1} из гаража?", { p0: bike.make, p1: bike.model }))) return; try { await api(`/api/motorcycles/${bike.id}`, { method: 'DELETE' }); setItems((list) => list.filter((item) => item.id !== bike.id)) } catch (err) { setError(getErrorMessage(err)) } }
  if (authLoading) return <LoadingState label={t("Проверяю вход…")}/>
  return <div className="mc-account-page mc-garage-page"><PageTitle eyebrow={t("Личное")} title={t("Мой гараж")} description={t("Храните список своей техники в одном месте.")} action={user && <button className="button button-primary" disabled={busy || uploading} onClick={() => { resetCreator(); openCreator() }}>{t("Добавить мотоцикл")}</button>}/>{!user ? <div className="panel callout">{t("Войдите, чтобы открыть свой гараж.")}{' '}<Link to="/login">{t("Войти")}</Link></div> : <>
    <details className="panel create-panel" ref={creator}><summary>{editing ? t("Изменить мотоцикл") : t("Добавить мотоцикл")}</summary><form className="form-grid" key={`${editing?.id ?? 'new-bike'}-${formVersion}`} onSubmit={save}><MakeModelFields value={makeModel} onChange={setMakeModel} disabled={busy || uploading}/><label>{t("Год")}<input name="year" disabled={busy || uploading} type="number" min="1885" max={new Date().getFullYear() + 1} defaultValue={editing?.year ?? ''}/></label><label>{t("Пробег, км")}<input name="mileage" disabled={busy || uploading} type="number" min="0" defaultValue={editing?.mileage ?? ''}/></label><div className="field-wide"><MediaUploader value={media} onChange={setMedia} accept="images" disabled={busy} onBusyChange={setUploading}/></div><div className="form-buttons"><button className="button button-primary" disabled={busy||uploading}>{busy ? t("Сохраняю…") : editing ? t("Сохранить") : t("Добавить")}</button>{editing && <button type="button" className="button button-quiet" disabled={busy || uploading} onClick={resetCreator}>{t("Отмена")}</button>}</div></form></details>
    {error && <ErrorState message={error} onRetry={load}/>}{loading ? <LoadingState/> : items.length === 0 ? <EmptyState title={t("В гараже пока пусто")} description={t("Добавьте свой первый мотоцикл.")}/> : <div className="card-grid mc-vehicle-grid">{items.map((bike) => <article className="panel bike-card mc-vehicle-card" key={bike.id}>{bike.media?.length?<MediaGallery items={bike.media}/>:<div className="mc-vehicle-art" aria-hidden="true"><Icon name="bike" size={100}/></div>}<div className="mc-vehicle-copy"><p className="eyebrow">{bike.year || t("Год не указан")}</p><h2>{bike.make} {bike.model}</h2><p>{bike.mileage ? t("{p0} км", { p0: bike.mileage.toLocaleString(getIntlLocale()) }) : t("Пробег не указан")}</p><div className="card-actions"><Link className="button button-secondary" to={`/garage/${encodeURIComponent(bike.id)}/maintenance`} aria-label={t("Журнал обслуживания {p0} {p1}", { p0: bike.make, p1: bike.model })}>{t("Журнал обслуживания")}</Link><button className="button button-quiet" disabled={busy || uploading} onClick={() => { setMakeModel({ make: bike.make, model: bike.model }); setMedia(bike.media ?? []); setFormVersion(version => version + 1); setEditing(bike); openCreator(); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{t("Изменить")}</button><button className="button button-danger-quiet" onClick={() => void remove(bike)}>{t("Удалить")}</button></div></div></article>)}</div>}
  </>}</div>
}
