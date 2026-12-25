import { api } from '../../shared/api'
import type { MediaItem } from './MediaUploader'

/** Use cookie-authenticated API for control requests; upload bytes directly to Blob. */
export async function uploadMedia(files: File[]): Promise<{ media: MediaItem[] }> {
  const { storage } = await api<{ storage: 'local' | 'blob' }>('/api/media/storage')
  if (storage === 'local') {
    const form = new FormData()
    files.forEach(file => form.append('files', file))
    return api('/api/media', { method: 'POST', body: form })
  }
  const { put } = await import('@vercel/blob/client')
  const media: MediaItem[] = []
  try {
    // Sequential uploads bound memory and preserve selection order.
    for (const file of files) {
      const prepared = await api<{ pathname: string; token: string; ticket: string }>('/api/media/prepare', {
        method: 'POST', body: JSON.stringify({ originalName: file.name, size: file.size, mimeType: file.type }),
      })
      await put(prepared.pathname, file, { access: 'private', token: prepared.token, contentType: file.type, multipart: file.size > 5 * 1024 * 1024 })
      const result = await api<{ media: MediaItem[] }>('/api/media/finalize', { method: 'POST', body: JSON.stringify({ ticket: prepared.ticket }) })
      media.push(...result.media)
    }
    return { media }
  } catch (error) {
    // Batch failure must not leave finalized attachments invisible to the caller.
    await Promise.allSettled(media.map(item => api(`/api/media/${item.id}`, { method: 'DELETE' })))
    throw error
  }
}
