import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '../../shared/api'
import type { User } from '../../shared/types'
import { useLocale } from '../../shared/i18n'

type AuthContextValue = {
  user: User | null
  blocked: boolean
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (displayName: string, email: string, password: string) => Promise<void>
  updateUser: (user: User) => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const { t } = useLocale()
  const [deletionCancelled, setDeletionCancelled] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const blocked = () => { setUser(null); setBlocked(true) }
    const revoked = () => { setUser(null); setBlocked(false); setDeletionCancelled(false) }
    window.addEventListener('motoclub:blocked', blocked)
    window.addEventListener('motoclub:session-revoked', revoked)
    return () => {
      window.removeEventListener('motoclub:blocked', blocked)
      window.removeEventListener('motoclub:session-revoked', revoked)
    }
  }, [])

  useEffect(() => {
    let active = true
    api<{ user: User }>('/api/auth/me')
      .then(({ user: current }) => { if (active) setUser(current) })
      .catch(() => { if (active) setUser(null) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    user,
    blocked,
    loading,
    async signIn(email, password) {
      const result = await api<{ user: User; deletionCancelled?: boolean }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
      setDeletionCancelled(Boolean(result.deletionCancelled))
      setBlocked(false)
      setUser(result.user)
    },
    async signUp(displayName, email, password) {
      const result = await api<{ user: User }>('/api/auth/register', { method: 'POST', body: JSON.stringify({ displayName, email, password }) })
      setBlocked(false)
      setUser(result.user)
    },
    updateUser(nextUser) { setUser(nextUser) },
    async signOut() {
      try {
        await api('/api/auth/logout', { method: 'POST' })
      } finally {
        setUser(null)
        setDeletionCancelled(false)
        setBlocked(false)
      }
    },
  }), [blocked, loading, user])

  return <AuthContext.Provider value={value}>{deletionCancelled && <div className="panel" role="status">{t('Удаление аккаунта отменено. Ваш аккаунт сохранён.')} <button type="button" className="button button-secondary" onClick={() => setDeletionCancelled(false)}>{t('Закрыть')}</button></div>}{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
