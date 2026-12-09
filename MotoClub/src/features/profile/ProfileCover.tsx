import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { api, getErrorMessage } from '../../shared/api'
import { useLocale } from '../../shared/i18n'
import type { User } from '../../shared/types'
import { profileCopy as p } from './copy'
import ProfileCoverImage from './ProfileCoverImage'
import './profile-cover.css'

export default function ProfileCover() {
  useLocale()
  const { user, updateUser } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const uploaded = useRef<{ file: File; id: string } | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!file) { setPreview(''); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  if (!user) return null

  async function save(remove = false) {
    if (busy || (!remove && !file)) return
    setBusy(true); setError(''); setStatus('')
    try {
      let mediaId: string | null = null
      if (!remove && file) {
        if (uploaded.current?.file !== file) {
          const form = new FormData(); form.append('files', file)
          const result = await api<{ media: { id: string }[] }>('/api/media', { method: 'POST', body: form })
          uploaded.current = { file, id: result.media[0].id }
        }
        mediaId = uploaded.current!.id
      }
      const result = await api<{ user: User }>('/api/profile/cover', { method: 'PATCH', body: JSON.stringify({ mediaId }) })
      updateUser(result.user)
      uploaded.current = null
      setFile(null)
      setStatus(remove ? 'Обложка удалена.' : 'Обложка сохранена.')
      requestAnimationFrame(() => input.current?.focus())
    } catch (err) { setError(getErrorMessage(err)) }
    finally { setBusy(false) }
  }

  return <section className="panel mc-profile-cover-editor" aria-labelledby="profile-cover-title" aria-busy={busy}>
    <h2 id="profile-cover-title">{p('Обложка профиля')}</h2>
    {preview ? <div className="mc-profile-cover"><img src={preview} alt={p('Предпросмотр обложки')}/></div> : <ProfileCoverImage url={user.profile?.coverUrl}/>}
    <label>{p('Выбрать обложку')}<input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy} onChange={event => {
      const next = event.target.files?.[0]
      event.target.value = ''; setError(''); setStatus('')
      if (!next) return
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(next.type) || next.size > 10 * 1024 * 1024) {
        setFile(null); uploaded.current = null
        setError(p('Выберите JPEG, PNG, WebP или GIF до 10 МБ.')); return
      }
      uploaded.current = null
      setFile(next)
    }}/></label>
    <small>{p('JPEG, PNG, WebP или GIF до 10 МБ.')}</small>
    <div className="form-buttons">
      {file && <><button type="button" className="button button-primary" disabled={busy} onClick={() => void save()}>{p(busy ? 'Сохраняю…' : 'Сохранить обложку')}</button><button type="button" className="button button-quiet" disabled={busy} onClick={() => { setFile(null); uploaded.current = null; setError('') }}>{p('Отмена')}</button></>}
      {user.profile?.coverUrl && <button type="button" className="button button-danger-quiet" disabled={busy} onClick={() => void save(true)}>{p('Удалить обложку')}</button>}
    </div>
    <p role="status" aria-live="polite">{busy ? p('Сохраняю…') : p(status)}</p>
    {error && <p role="alert" className="form-error">{error}</p>}
  </section>
}
