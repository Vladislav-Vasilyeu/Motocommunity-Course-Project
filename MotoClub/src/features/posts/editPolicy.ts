import { useEffect, useState } from 'react'
import { getLocale, formatDate } from '../../shared/i18n'
import type { RichPost } from './types'
const WINDOW_MS = 24 * 60 * 60 * 1000
// A server observation owns the budget; local object clones must not restart it.
const receivedAt = new WeakMap<RichPost, number>()
const observedAt = new Map<string, number>()
export function postEditDeadline(post: Pick<RichPost, 'createdAt' | 'editUntil'>) {
  return post.editUntil ?? new Date(new Date(post.createdAt).getTime() + WINDOW_MS).toISOString()
}
export function isPostEditable(post: RichPost, now = Date.now()) {
  if (post.canEdit === false) return false
  if (typeof post.editRemainingMs === 'number') {
    if (!Number.isFinite(post.editRemainingMs) || post.editRemainingMs <= 0) return false
    const monotonicNow = performance.now()
    const observation = post.editObservedAt ? `${post.id}:${post.editObservedAt}` : undefined
    let received = observation ? observedAt.get(observation) : receivedAt.get(post)
    if (received === undefined) {
      received = monotonicNow
      if (observation) observedAt.set(observation, received)
      else receivedAt.set(post, received)
    }
    return monotonicNow - received < Math.min(WINDOW_MS, post.editRemainingMs)
  }
  const created = new Date(post.createdAt).getTime()
  return Number.isFinite(created) && now >= created && now < new Date(postEditDeadline(post)).getTime()
}
export function usePostEditClock(post?: RichPost) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!post || post.canEdit === false) return
    const tick = () => setTick(value => value + 1)
    tick()
    const timer = window.setInterval(tick, 1000)
    window.addEventListener('focus', tick)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick) }
  }, [post])
  return Date.now()
}
export function editCopy(key: 'expired' | 'deadline', post?: RichPost) {
  if (key === 'expired') return getLocale() === 'ru'
    ? 'Редактирование доступно в течение 24 часов после создания публикации. Вы можете удалить её.'
    : 'Posts can be edited within 24 hours of creation. You can still delete this post.'
  const deadline = post ? formatDate(postEditDeadline(post), { dateStyle: 'medium', timeStyle: 'short' }) : ''
  return getLocale() === 'ru' ? `Можно редактировать до ${deadline} (24 часа после создания).` : `You can edit until ${deadline} (24 hours after creation).`
}
