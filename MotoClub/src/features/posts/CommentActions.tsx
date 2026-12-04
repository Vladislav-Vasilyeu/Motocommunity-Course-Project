import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { p } from './copy'

type CommentActionsProps = {
  onEdit?: () => void
  onDelete?: () => void
  onReport?: () => void
  disabled: boolean
  label?: string
}

export default function CommentActions({ onEdit, onDelete, onReport, disabled, label = p('Действия с комментарием') }: CommentActionsProps) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0 })
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const panelId = useId()

  function close(restoreFocus = false) {
    setOpen(false)
    if (restoreFocus) trigger.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return
    const anchor = trigger.current.getBoundingClientRect()
    const menu = panel.current.getBoundingClientRect()
    const top = anchor.bottom + menu.height + 8 <= window.innerHeight
      ? anchor.bottom + 4
      : Math.max(8, anchor.top - menu.height - 4)
    setPosition({ top, left: Math.max(8, Math.min(anchor.right - menu.width, window.innerWidth - menu.width - 8)) })
    panel.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
  }, [open])

  useEffect(() => {
    if (!open) return
    const isInside = (target: EventTarget | null) => target instanceof Node
      && (trigger.current?.contains(target) || panel.current?.contains(target))
    const onPointerDown = (event: PointerEvent) => {
      if (!isInside(event.target)) close()
    }
    const onFocusIn = (event: FocusEvent) => {
      if (!isInside(event.target)) close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close(true)
      }
      if (event.key === 'Tab' && panel.current?.contains(document.activeElement)) {
        const buttons = Array.from(panel.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
        if (event.shiftKey && document.activeElement === buttons[0]) {
          event.preventDefault()
          close(true)
        } else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
          // The portal sits at the end of body; continue from its trigger in page order.
          const focusable = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]'))
            .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[inert]') && element.getClientRects().length && !panel.current?.contains(element))
          const next = focusable[focusable.indexOf(trigger.current!) + 1]
          event.preventDefault()
          close()
          if (next) next.focus()
          else trigger.current?.focus({ preventScroll: true })
        }
      }
    }
    const onViewportChange = () => close(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [open])

  function choose(action: () => void) {
    close(true)
    action()
  }

  return <div className={`mc-comment-actions${open ? ' is-open' : ''}`}>
    <button ref={trigger} type="button" className="mc-comment-actions-trigger"
      aria-label={label} title={label}
      aria-expanded={open} aria-controls={panelId} disabled={disabled}
      onClick={() => setOpen(value => !value)}><span aria-hidden="true">⋯</span></button>
    {open && createPortal(<div ref={panel} id={panelId} className="mc-comment-actions-panel"
      style={position} role="group" aria-label={label}>
      {onEdit && <button type="button" onClick={() => choose(onEdit)}>{p('Редактировать')}</button>}
      {onDelete && <button type="button" className="mc-comment-delete" onClick={() => choose(onDelete)}>{p('Удалить')}</button>}
      {onReport && <button type="button" onClick={() => choose(onReport)}>{p('Пожаловаться')}</button>}
    </div>, document.body)}
  </div>
}
