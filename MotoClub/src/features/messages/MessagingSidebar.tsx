import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api, getErrorMessage } from '../../shared/api'
import Avatar from '../../shared/Avatar'
import { getIntlLocale, t, useLocale } from '../../shared/i18n'
import type { Dialog, User } from '../../shared/types'
import { ErrorState, LoadingState } from '../../shared/ui'
import { useDebouncedValue, usePageResource } from '../../pages/usePageResource'
import { useRealtimeEvent } from '../realtime/useRealtimeEvent'
import { chatText as c } from '../realtime/copy'
import type { ChatGroup } from '../realtime/types'

// Keep existing lists mounted while a realtime event refreshes their previews.
function useSidebarResource<T>(path: string, userId: string) {
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{ data?: T; error: string }>({ error: '' })
  const reload = useCallback(() => setRevision(value => value + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    api<T>(path, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setState({ data, error: '' }) })
      .catch(error => { if (!controller.signal.aborted) setState(previous => ({ ...previous, error: getErrorMessage(error) })) })
    return () => controller.abort()
  }, [path, userId, revision])
  return { ...state, reload }
}

export default function MessagingSidebar({ userId }: { userId: string }) {
  useLocale()
  const { pathname: rawPathname } = useLocation()
  const pathname = rawPathname.replace(/\/+$/, '') || '/'
  const [query, setQuery] = useState('')
  const search = useDebouncedValue(query.trim())
  const needle = query.trim().toLocaleLowerCase(getIntlLocale())
  const dialogs = useSidebarResource<{ dialogs: Dialog[] }>('/api/dialogs', userId)
  const groups = useSidebarResource<{ groups: ChatGroup[] }>('/api/groups', userId)
  const people = usePageResource<{ users: User[] }>(search.length >= 2 ? `/api/users?search=${encodeURIComponent(search)}` : null, userId)
  useRealtimeEvent('direct:message', dialogs.reload)
  useRealtimeEvent('group:message', groups.reload)
  useRealtimeEvent('group:changed', groups.reload)
  useRealtimeEvent('group:removed', groups.reload)
  useRealtimeEvent('realtime:refresh', () => { dialogs.reload(); groups.reload() })
  useEffect(() => {
    const refresh = () => { dialogs.reload(); groups.reload() }
    window.addEventListener('motoclub:conversations-changed', refresh)
    return () => window.removeEventListener('motoclub:conversations-changed', refresh)
  }, [dialogs.reload, groups.reload])

  const existingIds = new Set(dialogs.data?.dialogs.map(dialog => dialog.user.id))
  const results = search === query.trim() ? people.data?.users.filter(person => person.id !== userId && !existingIds.has(person.id)) ?? [] : []
  const rows = [
    ...(dialogs.data?.dialogs ?? []).map(dialog => ({ id: dialog.user.id, to: `/messages/${dialog.user.id}`, name: dialog.user.displayName, preview: (dialog.lastMessage.senderId === userId ? t('Вы: ') : '') + dialog.lastMessage.content, date: dialog.lastMessage.createdAt, avatar: dialog.user.profile?.avatarUrl, group: false })),
    ...(groups.data?.groups ?? []).map(group => ({ id: group.id, to: `/groups/${group.id}`, name: group.name, preview: group.messages?.[0]?.content ?? `${c('Участников')}: ${group.members.length}`, date: group.messages?.[0]?.createdAt ?? '', avatar: group.avatarUrl, group: true })),
  ].filter(row => !needle || `${row.name} ${row.preview}`.toLocaleLowerCase(getIntlLocale()).includes(needle))
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, getIntlLocale()))
  return <aside className="panel mc-messaging-sidebar" aria-label={t('Сообщения')}>
    <div className="mc-messaging-search"><input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label={t('Поиск')} placeholder={t('Поиск')}/></div>
    <div className="mc-messaging-list">
      {dialogs.error && <ErrorState message={dialogs.error} onRetry={dialogs.reload}/>}
      {groups.error && <ErrorState message={groups.error} onRetry={groups.reload}/>}
      {!dialogs.data && !dialogs.error && <LoadingState/>}
      {rows.map(row => <Link key={`${row.group}:${row.id}`} to={row.to} preventScrollReset className={`dialog-row${pathname === row.to ? ' mc-dialog-selected' : ''}`} aria-current={pathname === row.to ? 'page' : undefined}>
        <Avatar name={row.name} url={row.avatar}/><span className="dialog-person"><strong>{row.name}</strong><span className="dialog-preview">{row.preview}</span></span>{row.date && <time dateTime={row.date}>{new Intl.DateTimeFormat(getIntlLocale(),{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(row.date))}</time>}
      </Link>)}
      {search.length >= 2 && people.loading && <LoadingState label={t('Ищем участников…')}/>}
      {people.error && <ErrorState message={people.error} onRetry={people.reload}/>}
      {results.map(person => <Link key={person.id} to={`/messages/${person.id}`} preventScrollReset className={`dialog-row${pathname === `/messages/${person.id}` ? ' mc-dialog-selected' : ''}`} aria-current={pathname === `/messages/${person.id}` ? 'page' : undefined}>
        <Avatar name={person.displayName} url={person.profile?.avatarUrl}/><span className="dialog-person"><strong>{person.displayName}</strong><small>{t('Написать →')}</small></span>
      </Link>)}
      {dialogs.data && groups.data && !rows.length && !results.length && !people.loading && <p className="mc-messaging-empty">{t(needle ? 'Участники не найдены. Попробуйте другое имя.' : 'Пока нет сообщений')}</p>}
    </div>
    <Link to="/groups/new" className="button button-quiet mc-messaging-create">{c('Создать группу')}</Link>
  </aside>
}
