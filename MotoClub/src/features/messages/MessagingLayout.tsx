import { Link, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { t, useLocale } from '../../shared/i18n'
import { EmptyState, LoadingState } from '../../shared/ui'
import MessagingSidebar from './MessagingSidebar'
import '../../pages/reference-account.css'
import '../../pages/routes-messages.css'
import '../../pages/group-chat.css'
import './messaging.css'

export default function MessagingLayout() {
  useLocale()
  const { user, loading } = useAuth()
  const { pathname: rawPathname } = useLocation()
  const pathname = rawPathname.replace(/\/+$/, '') || '/'
  if (loading) return <LoadingState/>
  if (!user) return <EmptyState title={t('Сообщения')} description={t('Войдите, чтобы открыть свои диалоги.')} action={<Link to="/login" className="button button-primary">{t('Войти')}</Link>}/>
  return <div className={`mc-messaging-layout${pathname === '/messages' ? ' mc-messaging-index' : ' mc-messaging-detail'}`}>
    <MessagingSidebar key={user.id} userId={user.id}/>
    <div className="mc-messaging-outlet"><Outlet/></div>
  </div>
}
