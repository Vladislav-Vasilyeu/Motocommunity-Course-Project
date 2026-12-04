import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { api, getErrorMessage } from '../../shared/api'
import { useLocale } from '../../shared/i18n'
import type { User } from '../../shared/types'
import Avatar from '../../shared/Avatar'
import { profileCopy as p } from './copy'
import './profile-photo.css'

export default function ProfilePhoto() {
  useLocale()
  const { user, updateUser } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!file) { setPreview(''); return }
    const url = URL.createObjectURL(file); setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  if (!user) return null
  async function save(remove = false) {
    setBusy(true); setError(''); setStatus('')
    try {
      let mediaId: string | null = null
      if (!remove) {
        if (!file) return
        const form = new FormData(); form.append('files', file)
        const result = await api<{ media: { id: string }[] }>('/api/media', { method: 'POST', body: form })
        mediaId = result.media[0].id
      }
      const result = await api<{ user: User }>('/api/profile/avatar', { method: 'PATCH', body: JSON.stringify({ mediaId }) })
      updateUser(result.user); setFile(null); setStatus(remove ? 'Фото удалено.' : 'Фото сохранено.'); requestAnimationFrame(() => input.current?.focus())
    } catch (err) { setError(getErrorMessage(err)) } finally { setBusy(false) }
  }
  return <section className="panel mc-profile-photo" aria-labelledby="profile-photo-title" aria-busy={busy}>
    <h2 id="profile-photo-title">{p('Фото профиля')}</h2>
    {preview ? <img className="mc-profile-photo-preview" src={preview} alt={p('Фото профиля')}/> : <Avatar name={user.displayName} url={user.profile?.avatarUrl} className="mc-profile-photo-preview" decorative={false}/>}
    <label>{p('Выбрать фото')}<input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy} onChange={event => {
      const next = event.target.files?.[0]; event.target.value = ''; setError(''); setStatus('')
      if (!next) return
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(next.type) || next.size > 10 * 1024 * 1024) { setFile(null); setError(p('Выберите JPEG, PNG, WebP или GIF до 10 МБ.')); return }
      setFile(next)
    }}/></label>
    <small>{p('JPEG, PNG, WebP или GIF до 10 МБ.')}</small>
    <div className="form-buttons">
      {file && <><button type="button" className="button button-primary" disabled={busy} onClick={() => void save()}>{p(busy ? 'Сохраняю…' : 'Сохранить фото')}</button><button type="button" className="button button-quiet" disabled={busy} onClick={() => { setFile(null); setError('') }}>{p('Отмена')}</button></>}
      {user.profile?.avatarUrl && <button type="button" className="button button-danger-quiet" disabled={busy} onClick={() => void save(true)}>{p('Удалить фото')}</button>}
    </div>
    <p role="status" aria-live="polite">{busy ? p('Сохраняю…') : p(status)}</p>
    {error && <p role="alert" className="form-error">{error}</p>}
  </section>
}
