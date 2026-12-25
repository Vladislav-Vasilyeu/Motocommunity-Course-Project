import { useEffect, useLayoutEffect, useRef } from 'react'
import { io, type Socket } from 'socket.io-client'
import { useAuth } from '../auth/AuthProvider'
import { api, ApiError, API_URL } from '../../shared/api'

type Connection = { userId: string; socket: Socket; references: number; refresh: Set<() => void>; dispose: () => void }
let current: Connection | undefined

function createConnection(userId: string): Connection {
  const socket = io(API_URL || window.location.origin, { withCredentials: true, transports: ['websocket'] })
  const controller = new AbortController()
  const connection: Connection = { userId, socket, references: 0, refresh: new Set(), dispose: () => {} }
  let checking = false
  let lastRefresh = 0
  // HTTP is the source of truth when sockets reconnect or reach another instance.
  const catchUp = async () => {
    if (document.visibilityState === 'hidden' || !navigator.onLine || checking || Date.now() - lastRefresh < 1000) return
    lastRefresh = Date.now()
    checking = true
    try {
      await api('/api/auth/me', { signal: controller.signal })
    } catch (error) {
      if (!controller.signal.aborted && current === connection && error instanceof ApiError && error.status === 401) {
        window.dispatchEvent(new Event('motoclub:session-revoked'))
        return
      }
      if (error instanceof ApiError && error.code === 'USER_BLOCKED') return
      // Offline/5xx errors never revoke the local session; consumers can retry.
    } finally { checking = false }
    if (!controller.signal.aborted && current === connection) connection.refresh.forEach(callback => callback())
  }
  const refresh = () => { void catchUp() }
  const timer = window.setInterval(refresh, 15_000)
  socket.on('connect', refresh)
  window.addEventListener('focus', refresh)
  window.addEventListener('online', refresh)
  document.addEventListener('visibilitychange', refresh)
  connection.dispose = () => {
    controller.abort()
    window.clearInterval(timer)
    socket.off('connect', refresh)
    window.removeEventListener('focus', refresh)
    window.removeEventListener('online', refresh)
    document.removeEventListener('visibilitychange', refresh)
    socket.disconnect()
  }
  return connection
}

/** Shared cookie-authenticated connection; no client-readable session tokens. */
export function useRealtimeEvent<T = unknown>(event: string, handler: (payload: T) => void) {
  const { user } = useAuth()
  const latest = useRef(handler)
  useLayoutEffect(() => { latest.current = handler }, [handler])
  useEffect(() => {
    if (!user) {
      current?.dispose()
      current = undefined
      return
    }
    if (current?.userId !== user.id) {
      current?.dispose()
      current = createConnection(user.id)
    }
    const connection = current
    connection.references++
    const callback = (payload: T) => latest.current(payload)
    const refresh = () => latest.current(undefined as T)
    if (event === 'realtime:refresh') connection.refresh.add(refresh)
    else connection.socket.on(event, callback)
    return () => {
      if (event === 'realtime:refresh') connection.refresh.delete(refresh)
      else connection.socket.off(event, callback)
      connection.references--
      if (!connection.references) {
        connection.dispose()
        if (current === connection) current = undefined
      }
    }
  }, [event, user?.id])
}
