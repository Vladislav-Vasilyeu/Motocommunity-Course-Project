import { useEffect, useId, useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { p } from './copy'
import '../../shared/confirm.css'

export default function GuestPostDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId(), descriptionId = useId()
  const location = useLocation()
  const query = new URLSearchParams({ returnTo: location.pathname + location.search + location.hash })
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const node = dialog.current
    const overflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    node?.showModal()
    return () => {
      node?.close()
      document.documentElement.style.overflow = overflow
      if (previous?.isConnected) previous.focus()
    }
  }, [])
  return <dialog ref={dialog} className="mc-confirm-dialog mc-post-guest-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const rect = event.currentTarget.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose()
    }}>
    <button autoFocus type="button" className="button button-secondary mc-post-guest-close" aria-label={p('Закрыть')} onClick={onClose}>×</button>
    <h2 id={titleId}>{p('Вы не вошли в аккаунт')}</h2>
    <p id={descriptionId}>{p('Войдите или создайте аккаунт, чтобы оценивать и сохранять публикации.')}</p>
    <div className="mc-confirm-actions">
      <Link className="button button-secondary" to={`/register?${query}`}>{p('Создать аккаунт')}</Link>
      <Link className="button button-primary" to={`/login?${query}`}>{p('Войти')}</Link>
    </div>
  </dialog>
}
