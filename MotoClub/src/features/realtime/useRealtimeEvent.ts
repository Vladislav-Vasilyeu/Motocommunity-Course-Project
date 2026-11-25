import { useEffect, useLayoutEffect, useRef } from 'react'
import { io, type Socket } from 'socket.io-client'
import { useAuth } from '../auth/AuthProvider'
import { API_URL } from '../../shared/api'

let current: { userId: string; socket: Socket; references: number } | undefined

/** Shared cookie-authenticated connection; no client-readable session tokens. */
export function useRealtimeEvent<T = unknown>(event: string, handler: (payload: T) => void) {
  const { user } = useAuth()
  const latest = useRef(handler)
  useLayoutEffect(() => { latest.current = handler }, [handler])
  useEffect(() => {
    if (!user) {
      current?.socket.disconnect()
      current = undefined
      return
    }
    if (current?.userId !== user.id) {
      current?.socket.disconnect()
      current = { userId: user.id, socket: io(API_URL, { withCredentials: true }), references: 0 }
    }
    const connection = current
    connection.references++
    const callback = (payload: T) => latest.current(payload)
    connection.socket.on(event, callback)
    return () => {
      connection.socket.off(event, callback)
      connection.references--
      if (!connection.references) {
        connection.socket.disconnect()
        if (current === connection) current = undefined
      }
    }
  }, [event, user?.id])
}
