import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react'

/** Grows with native and controlled input, preserving the form's minimum/max height. */
const AutoTextarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function AutoTextarea({ onInput, style, ...props }, forwardedRef) {
  const element = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(forwardedRef, () => element.current!, [])

  function fit() {
    const field = element.current
    if (!field || !field.getClientRects().length) return
    const css = getComputedStyle(field)
    const number = (value: string) => Number.parseFloat(value) || 0
    const border = number(css.borderTopWidth) + number(css.borderBottomWidth)
    const padding = number(css.paddingTop) + number(css.paddingBottom)
    const line = number(css.lineHeight) || number(css.fontSize) * 1.5
    const minimum = Math.max(number(css.minHeight), field.rows * line + padding + border)
    const maximum = css.maxHeight === 'none' ? Infinity : number(css.maxHeight) || Infinity
    field.style.height = 'auto'
    const content = Math.max(minimum, field.scrollHeight + border)
    field.style.height = `${Math.min(content, maximum)}px`
    field.style.overflowY = content > maximum ? 'auto' : 'hidden'
  }

  useLayoutEffect(fit)
  useLayoutEffect(() => {
    const field = element.current
    if (!field) return
    let frame = 0
    let active = true
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { if (active) fit() })
    }
    let width = -1
    const observer = new ResizeObserver(entries => {
      const next = entries[0]?.contentRect.width
      if (next !== undefined && next !== width) { width = next; schedule() }
    })
    observer.observe(field)
    field.form?.addEventListener('reset', schedule)
    // Opening a collapsed editor changes its available geometry.
    const details = field.closest('details')
    details?.addEventListener('toggle', schedule)
    void document.fonts.ready.then(() => { if (active) schedule() })
    return () => {
      active = false
      cancelAnimationFrame(frame)
      observer.disconnect()
      field.form?.removeEventListener('reset', schedule)
      details?.removeEventListener('toggle', schedule)
    }
  }, [])

  return <textarea {...props} ref={element} style={{ ...style, resize: 'none' }} onInput={event => { onInput?.(event); fit() }}/>
})

export default AutoTextarea
