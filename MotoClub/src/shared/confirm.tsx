import { useEffect, useRef, useSyncExternalStore } from 'react'
import { t, useLocale } from './i18n'
import './confirm.css'

type Options = { title?: string; confirmLabel?: string; danger?: boolean }
type Request = { message: string; options: Options; resolve: (value: boolean) => void }
let requests: Request[] = []
const listeners = new Set<() => void>()
const notify = () => listeners.forEach(listener => listener())
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
const snapshot = () => requests[0]

/** Non-blocking confirmation; callers must await the user's decision. */
export function confirmAction(message: string, options: Options = {}): Promise<boolean> {
  return new Promise(resolve => { requests = [...requests, { message, options, resolve }]; notify() })
}

export function ConfirmHost() {
  useLocale()
  const request = useSyncExternalStore(subscribe, snapshot)
  const dialog = useRef<HTMLDialogElement>(null)
  function finish(value: boolean) {
    if (!request || requests[0] !== request) return
    dialog.current?.close()
    requests = requests.slice(1); request.resolve(value); notify()
  }
  useEffect(() => {
    if (!request) return
    const previous = document.activeElement as HTMLElement | null
    const node = dialog.current
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    node?.showModal()
    return () => { node?.close(); document.documentElement.style.overflow = previousOverflow; previous?.isConnected && previous.focus() }
  }, [request])
  if (!request) return null
  const danger = request.options.danger ?? /удал|исключ|заблок|delete|remove|block/i.test(request.message)
  return <dialog ref={dialog} className="mc-confirm-dialog" aria-labelledby="mc-confirm-title" aria-describedby="mc-confirm-description"
    onCancel={event => { event.preventDefault(); finish(false) }}
    onClick={event => { if (event.target !== event.currentTarget) return; const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) finish(false) }}>
    <h2 id="mc-confirm-title">{request.options.title || t('Подтвердить действие')}</h2>
    <p id="mc-confirm-description">{request.message}</p>
    <div className="mc-confirm-actions"><button autoFocus type="button" className="button button-secondary" onClick={() => finish(false)}>{t('Отмена')}</button><button type="button" className={`button ${danger ? 'mc-confirm-danger' : 'button-primary'}`} onClick={() => finish(true)}>{request.options.confirmLabel || t('Подтвердить')}</button></div>
  </dialog>
}
