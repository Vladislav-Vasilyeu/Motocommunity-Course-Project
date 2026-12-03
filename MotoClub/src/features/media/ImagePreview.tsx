import { useEffect, useRef } from 'react'
import { t, useLocale } from '../../shared/i18n'
import './image-preview.css'

export default function ImagePreview({ src, label, close }: { src: string; label: string; close: () => void }) {
  useLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const node = dialog.current
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    node?.showModal()
    return () => { node?.close(); document.documentElement.style.overflow = previousOverflow; if (previous?.isConnected) previous.focus() }
  }, [])
  return <dialog ref={dialog} className="mc-image-preview" aria-label={label} onCancel={event => { event.preventDefault(); close() }} onClick={event => { if (event.target === event.currentTarget) close() }}>
    <button autoFocus type="button" className="button button-secondary mc-image-close" aria-label={t('Закрыть')} onClick={close}>×</button>
    <img src={src} alt={label} crossOrigin="use-credentials"/>
  </dialog>
}
