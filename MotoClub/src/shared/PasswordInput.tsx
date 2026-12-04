import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react'
import { useLocale } from './i18n'
import './PasswordInput.css'
import { validPassword, passwordRequirements } from './password-policy'

export default function PasswordInput({ id, className = '', strengthPolicy = false, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { strengthPolicy?: boolean }) {
  const { t } = useLocale()
  const generatedId = useId()
  const inputId = id ?? generatedId
  const [visible, setVisible] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(String(props.value ?? props.defaultValue ?? ''))
  useEffect(() => {
    const input = field.current, form = input?.form
    const reset = () => { setDraft(String(props.defaultValue ?? '')); input?.setCustomValidity('') }
    form?.addEventListener('reset', reset)
    return () => form?.removeEventListener('reset', reset)
  }, [props.defaultValue])
  const valid = validPassword(draft)
  const strength = !draft ? 0 : !valid ? 1 : draft.length >= 16 && /\p{Lu}/u.test(draft) && /\p{Ll}/u.test(draft) ? 3 : 2
  return <span className="password-field"><span className="password-input">
    <input {...props} ref={field} id={inputId} className={className} type={visible ? 'text' : 'password'} aria-describedby={strengthPolicy ? `${inputId}-policy` : props['aria-describedby']} onChange={event => { setDraft(event.currentTarget.value); if (strengthPolicy) event.currentTarget.setCustomValidity(!event.currentTarget.value || validPassword(event.currentTarget.value) ? '' : t(passwordRequirements)); props.onChange?.(event) }} />
    <button type="button" className="password-input-toggle" aria-controls={inputId}
      aria-label={t(visible ? 'Скрыть пароль' : 'Показать пароль')} aria-pressed={visible}
      disabled={props.disabled} onClick={() => setVisible(value => !value)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible && <path d="m3 3 18 18"/>}</svg>
    </button>
  </span>{strengthPolicy && <span className="password-policy" id={`${inputId}-policy`}><span>{t(passwordRequirements)}</span>{draft && <span className="password-strength"><meter min={0} max={3} value={strength} aria-label={t('Надёжность пароля')}/><span role="status">{t(strength === 1 ? 'Слабый пароль' : strength === 2 ? 'Надёжный пароль' : 'Очень надёжный пароль')}</span></span>}</span>}</span>
}
