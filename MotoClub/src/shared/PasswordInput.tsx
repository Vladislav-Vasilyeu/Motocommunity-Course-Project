import { useId, useState, type InputHTMLAttributes } from 'react'
import { useLocale } from './i18n'
import './PasswordInput.css'

export default function PasswordInput({ id, className = '', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const { t } = useLocale()
  const generatedId = useId()
  const inputId = id ?? generatedId
  const [visible, setVisible] = useState(false)
  return <span className="password-input">
    <input {...props} id={inputId} className={className} type={visible ? 'text' : 'password'} />
    <button type="button" className="password-input-toggle" aria-controls={inputId}
      aria-label={t(visible ? 'Скрыть пароль' : 'Показать пароль')} aria-pressed={visible}
      disabled={props.disabled} onClick={() => setVisible(value => !value)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible && <path d="m3 3 18 18"/>}</svg>
    </button>
  </span>
}
