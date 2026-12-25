import { useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import Icon from '../shared/Icon'
import Avatar from '../shared/Avatar'
import { useLocale } from '../shared/i18n'
import { useTheme, type Theme } from '../features/preferences/theme'
import { useRealtimeEvent } from '../features/realtime/useRealtimeEvent'
import NotificationCenter from '../features/notifications/NotificationCenter'
import './RoadPulse.css'
import './ReferenceLayout.css'
import './SocialLayout.css'
import '../shared/file-input.css'
import HeaderSearch from '../features/search/HeaderSearch'

const mainLinks = [
  { to: '/', label: 'Лента', icon: 'home', end: true },
  { to: '/communities', label: 'Клубы', icon: 'users' },
  { to: '/market', label: 'Маркет', icon: 'listing' },
  { to: '/messages', label: 'Сообщения', icon: 'message' },
]
const personalLinks = [
  { to: '/saved', label: 'Сохранённые публикации', icon: 'bookmark' },
  { to: '/garage', label: 'Мой гараж', icon: 'bike' },
  { to: '/friends', label: 'Друзья', icon: 'users' },
  { to: '/reports', label: 'Мои жалобы', icon: 'flag' },
]

export default function AppLayout() {
  const { t, locale, setLocale, storageAvailable: localeStorageAvailable } = useLocale()
  const { theme, resolvedTheme, setTheme, storageAvailable: themeStorageAvailable } = useTheme()
  const { user, signOut, blocked, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const { pathname, search, hash } = useLocation()
  const [signOutError, setSignOutError] = useState(false)
  useRealtimeEvent('account:blocked', () => window.dispatchEvent(new Event('motoclub:blocked')))
  useRealtimeEvent('account:session-revoked', () => {
    window.dispatchEvent(new Event('motoclub:session-revoked'))
    navigate('/login', { replace: true })
  })
  const isAdmin = user?.role === 'ADMIN'
  const adminLinks = [{to:'/admin',label:'Администрирование',icon:'dashboard'}, {to:'/moderation',label:'Модерация',icon:'gavel'}, {to:'/admin/support',label:'Поддержка',icon:'support'}]
  const links = isAdmin ? adminLinks : [...mainLinks, ...personalLinks]

  function secondaryNavigation() {
    return <>{user && !isAdmin && <Link to="/profile"><Icon name="users"/><span>{t('Профиль')}</span></Link>}{links.map(({ to, label, icon }) => <Link key={to} to={to} className={(to === '/admin' ? pathname === '/admin' : to === '/travel' ? pathname.startsWith('/travel') : to.includes('?') ? pathname + search === to : (pathname === to || (to !== '/' && pathname.startsWith(to + '/')) || (to === '/messages' && /^\/groups\/[^/]+$/.test(pathname)))) ? 'current' : ''}><Icon name={icon}/><span>{t(label)}</span></Link>)}</>
  }
  async function logout() {
    try { await signOut(); setSignOutError(false); navigate('/') } catch { setSignOutError(true) }
  }
  function navigation(mobile: boolean) {
    const items = isAdmin ? adminLinks.map(link => ({...link,end:link.to==='/admin'})) : mobile ? [...mainLinks, { to: '/garage', label: 'Гараж', icon: 'bike', end: false }] : mainLinks
    return <nav className={mobile ? 'road-mobile-nav' : 'road-nav'} aria-label={t('Основная навигация')}>{items.map(({ to, label, icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => isActive ? 'current' : ''}><Icon name={icon}/><span>{t(label)}</span></NavLink>)}</nav>
  }
  const normalizedPath = pathname.replace(/\/+$/, '') || '/'
  const chat = /^\/messages(?:\/|$)/.test(normalizedPath) || /^\/groups\/[^/]+$/.test(normalizedPath) && normalizedPath !== '/groups/new'
  if (authLoading) return <div className="loading-block" role="status">{t('Проверяю вход…')}</div>
  if (blocked && !['/blocked','/support','/login','/register'].includes(normalizedPath)) return <Navigate to="/blocked" replace/>
  if (isAdmin && !['/admin','/moderation','/admin/support','/settings/security','/reset-password'].includes(normalizedPath)) return <Navigate to="/admin" replace/>
  return <div className={`road-app mc-reference-app mc-social-app${chat ? ' mc-chat-layout' : ''}${isAdmin ? ' mc-admin-layout' : ''}${normalizedPath === '/blocked' ? ' mc-blocked-layout' : ''}`}>
    <a className="road-skip" href="#main-content">{t('Перейти к содержанию')}</a>
    <header className="road-header">
      <Link to={isAdmin ? "/admin" : "/"} className="road-brand"><span className="mc-brand-mark"><Icon name="bike" size={28}/></span><span>MOTO<span className="mc-brand-light">CLUB</span><small>RIDE. CONNECT. BELONG.</small></span></Link>
      {!isAdmin && normalizedPath !== '/blocked' && <HeaderSearch key={user?.id ?? 'guest'}/>}
      <div className="road-account">
        {user && !isAdmin && <NotificationCenter key={user.id}/> }
        <details className={`road-user mc-account-menu${user ? "" : " mc-guest-menu"}`} key={pathname + search} onKeyDown={e => {if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus()}}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))e.currentTarget.open=false}}>
          <summary aria-label={t(user ? 'Меню профиля' : 'Все разделы')}>{user ? <Avatar name={user.displayName} url={isAdmin ? undefined : user.profile?.avatarUrl}/> : <Icon name="menu"/>}</summary>
          <nav className="road-user-menu" aria-label={t('Меню профиля')}>
            {user && <Link to={isAdmin ? '/admin' : '/profile'}><Avatar name={user.displayName} url={isAdmin ? undefined : user.profile?.avatarUrl}/><strong>{user.displayName}</strong></Link>}
            <Link to={isAdmin ? '/settings/security' : '/settings'}><Icon name="settings"/>{t('Настройки')}</Link>
            {!isAdmin && <Link to="/support"><Icon name="support"/>{t('Поддержка')}</Link>}
            <div className="mc-mobile-sections">{normalizedPath !== '/blocked' && secondaryNavigation()}</div>
            <label className="mc-menu-preference"><Icon name="globe"/><span>{t('Язык интерфейса')}</span><select aria-label={t('Язык интерфейса')} value={locale} onChange={e => setLocale(e.target.value === 'en' ? 'en' : 'ru')}><option value="ru">Русский</option><option value="en">English</option></select></label>
            <label className="mc-menu-preference"><Icon name={resolvedTheme === 'dark' ? 'moon' : 'sun'}/><span>{t('Оформление')}</span><select aria-label={t('Оформление')} value={theme} onChange={e => setTheme(e.target.value as Theme)}><option value="system">{t('Системная')}</option><option value="light">{t('Светлая')}</option><option value="dark">{t('Тёмная')}</option></select></label>
            {(!themeStorageAvailable || !localeStorageAvailable) && <p className="form-error" role="status">{t(!themeStorageAvailable ? 'Не удалось сохранить тему. Выбор действует до закрытия страницы.' : 'Не удалось сохранить язык. Выбор действует до закрытия страницы.')}</p>}
            {user && <button onClick={() => void logout()}><Icon name="logout"/>{t('Выйти')}</button>}
          </nav>
        </details>
        {!user && <Link className="button button-primary mc-login" to="/login">{t('Войти')}</Link>}
      </div>
    </header>
    <div className="mc-app-grid">
      <aside className="mc-sidebar" aria-label={t('Личные разделы')}>
        <p className="eyebrow">{t(isAdmin ? 'Администрирование' : 'Мотосообщество')}</p>
        <nav>{secondaryNavigation()}</nav>
        <div className="mc-sidebar-note"><Icon name="bike" size={42}/><h3>Moto Club</h3><p>{t('Общайтесь, находите единомышленников и делитесь своей историей.')}</p>{!user && <Link to="/register">{t('Создать аккаунт')}</Link>}</div>
        <footer>MOTO CLUB © 2026<br/>RIDE TOGETHER</footer>
      </aside>
      <main className={['/login','/register','/forgot-password','/reset-password'].includes(pathname) ? 'page-container road-auth' : 'page-container'} id="main-content" tabIndex={-1}>
        {signOutError && <p className="form-error" role="alert">{t('Не удалось выйти. Попробуйте снова.')}</p>}
        <Outlet key={pathname === '/reset-password' ? `password-reset:${hash}` : user?.id ?? 'guest'}/>
      </main>
      <aside className="mc-rightbar" aria-label={t('Сообщество Moto Club')}>
        <section className="panel mc-community-panel"><p className="eyebrow">MOTO / COMMUNITY</p><Icon name="bike" size={76}/><h2>{t('Твои люди. Твоя дорога.')}</h2><p>{t('Общайтесь, находите единомышленников и делитесь своей историей.')}</p><Link className="button button-primary" to={user ? '/posts/new' : '/register'}><Icon name="plus"/>{t(user ? 'Создать публикацию' : 'Создать аккаунт')}</Link></section>
        <section className="panel mc-community-links"><h3>{t('Клубы')}</h3><p>{t('Найдите сообщество по интересам и присоединяйтесь к обсуждению.')}</p><Link to="/communities">{t('Найти клуб')}</Link></section>
        <p className="mc-footer">MOTO CLUB · 2026</p>
      </aside>
    </div>
    {navigation(true)}
  </div>
}
