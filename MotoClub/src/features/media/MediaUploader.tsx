import { useState } from 'react'
import { api, API_URL, getErrorMessage } from '../../shared/api'
import { useLocale } from '../../shared/i18n'
import { p } from '../posts/copy'
import './media.css'
import ImagePreview from './ImagePreview'

export type MediaItem = { id: string; mimeType: string; originalName?: string; size?: number; url?: string }
export function mediaUrl(item: MediaItem) { return `${API_URL}/api/media/${encodeURIComponent(item.id)}` }
export function MediaGallery({ items }: { items: MediaItem[] }) {
  const [selected, setSelected] = useState<MediaItem | null>(null)
  return <><div className="mc-media-gallery">{items.map(item => <figure key={item.id}>{item.mimeType.startsWith('video/') ? <video src={mediaUrl(item)} controls preload="metadata" playsInline crossOrigin="use-credentials" aria-label={item.originalName || p('Фото и видео')}/> : <button type="button" className="mc-image-trigger" aria-label={`${p('Фото')}: ${item.originalName || p('Открыть')}`} onClick={() => setSelected(item)}><img src={mediaUrl(item)} crossOrigin="use-credentials" alt={item.originalName || p('Фото')} loading="lazy"/></button>}</figure>)}</div>{selected && <ImagePreview src={mediaUrl(selected)} label={selected.originalName || p('Фото')} close={() => setSelected(null)}/>}</>
}
export default function MediaUploader({ value, onChange, disabled = false, maxFiles = 8, accept = 'all', onBusyChange }: { value: MediaItem[]; onChange: (items: MediaItem[]) => void; disabled?: boolean; maxFiles?: number; accept?: 'images' | 'all'; onBusyChange?: (busy: boolean) => void }) {
  useLocale()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <div className="mc-media-uploader"><label>{p(accept === 'images' ? 'Фото' : 'Фото и видео')}<input type="file" multiple accept={accept === 'images' ? 'image/jpeg,image/png,image/webp,image/gif' : 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime'} disabled={disabled || busy || value.length >= maxFiles} onChange={async event => {
    const files = Array.from(event.target.files ?? []); event.target.value = ''
    if (!files.length) return
    setError('')
    if (files.length + value.length > maxFiles) { setError(p('Не более 8 файлов')); return }
    if (files.some(file => file.size > (file.type.startsWith('image/') ? 10 : 50) * 1024 * 1024)) { setError(p('Фото до 10 МБ, видео до 50 МБ')); return }
    setBusy(true); onBusyChange?.(true)
    try { const form = new FormData(); files.forEach(file => form.append('files', file)); const result = await api<{media: MediaItem[]}>('/api/media', { method: 'POST', body: form }); onChange([...value, ...result.media]) }
    catch(err) { setError(getErrorMessage(err)) }
    finally { setBusy(false); onBusyChange?.(false) }
  }}/></label><small>{busy ? p('Загружаю…') : p('До 8 файлов: фото до 10 МБ, видео до 50 МБ.')}</small>{error && <p role="alert" className="error-text">{error}</p>}<MediaGallery items={value}/>{value.length > 0 && <ul className="mc-media-removals">{value.map((item, index) => <li key={item.id}><span>{item.originalName || `${p('Фото')} ${index + 1}`}</span><button type="button" className="button button-quiet" disabled={disabled || busy} onClick={() => onChange(value.filter(row => row.id !== item.id))} aria-label={`${p('Удалить вложение')} ${index + 1}`}>×</button></li>)}</ul>}</div>
}
export { MediaUploader }
