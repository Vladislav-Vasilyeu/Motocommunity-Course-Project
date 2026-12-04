import { useState } from 'react'
import { API_URL } from './api'
import './avatar.css'

function avatarSource(value?: string | null) {
  if (!value) return undefined
  if (/^\/api\/media\/[0-9a-f-]+$/i.test(value)) return `${API_URL}${value}`
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : undefined } catch { return undefined }
}

export default function Avatar({ name, url, className = '', decorative = true }: { name: string; url?: string | null; className?: string; decorative?: boolean }) {
  const src = avatarSource(url)
  const [failed, setFailed] = useState<string>()
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?'
  return <span className={`avatar mc-avatar ${className}`} role={decorative ? undefined : 'img'} aria-hidden={decorative || undefined} aria-label={decorative ? undefined : name}>
    {src && failed !== src ? <img src={src} alt="" referrerPolicy="no-referrer" crossOrigin={src.startsWith(`${API_URL}/api/media/`) ? 'use-credentials' : undefined} onError={() => setFailed(src)}/> : initials}
  </span>
}
