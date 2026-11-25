import { lazy, Suspense } from 'react'
import { createBrowserRouter, Link, Navigate, useLocation } from 'react-router'
import AppLayout from './AppLayout'
import { useLocale } from '../shared/i18n'
const AdminPage = lazy(() => import('../pages/AdminPage'))
const GroupChatPage = lazy(() => import('../pages/GroupChatPage'))
const UserPage = lazy(() => import('../pages/UserPage'))
const SearchPage = lazy(() => import('../pages/SearchPage'))
const PostPage = lazy(() => import('../pages/PostPage'))
const SavedPostsPage = lazy(() => import('../pages/SavedPostsPage'))

const SettingsPage = lazy(() => import('../pages/SettingsPage'))
const ReportsPage = lazy(() => import('../pages/ReportsPage'))
const ModerationPage = lazy(() => import('../pages/ModerationPage'))
const NotificationsPage = lazy(() => import('../pages/NotificationsPage'))
const MaintenancePage = lazy(() => import('../pages/MaintenancePage'))
const FeedPage = lazy(() => import('../pages/FeedPage'))
const TravelPage = lazy(() => import('../pages/TravelPage'))
const TripsPage = lazy(() => import('../pages/TripsPage'))
const CommunitiesPage = lazy(() => import('../pages/CommunitiesPage'))
const CommunityPage = lazy(() => import('../pages/CommunityPage'))
const MarketPage = lazy(() => import('../pages/MarketPage'))
const RoutesPage = lazy(() => import('../pages/RoutesPage'))
const RoutePage = lazy(() => import('../pages/RoutePage'))
const MessagesPage = lazy(() => import('../pages/MessagesPage'))
const DialogPage = lazy(() => import('../pages/DialogPage'))
const MapPage = lazy(() => import('../pages/MapPage'))
const GaragePage = lazy(() => import('../pages/GaragePage'))
const FriendsPage = lazy(() => import('../pages/FriendsPage'))
const ProfilePage = lazy(() => import('../pages/ProfilePage'))
const AuthPage = lazy(() => import('../pages/AuthPage'))

function PageLoader() { const { t } = useLocale(); return <div className="loading-block" role="status">{t("Загружаю страницу…")}</div> }
function wrap(Page: React.LazyExoticComponent<() => React.JSX.Element | null>) { return <Suspense fallback={<PageLoader />}><Page /></Suspense> }

function NotFoundPage() {
  const { t } = useLocale()
  return <section className="state-panel state-empty"><h1>404</h1><p>{t("Страница не найдена")}</p><Link className="button button-primary" to="/">{t("Вернуться в ленту")}</Link></section>
}

function LegacyTravelRedirect() {
  const location = useLocation()
  return <Navigate replace to={`/travel${location.pathname}${location.search}${location.hash}`}/>
}

export const router = createBrowserRouter([
  { element: <AppLayout />, children: [
    { path: '/admin', element: wrap(AdminPage) },
    { path: '/groups/:groupId', element: wrap(GroupChatPage) },
    { path: '/users/:id', element: wrap(UserPage) },
    { path: '/profile/:id', element: wrap(UserPage) },
    { path: '/search', element: wrap(SearchPage) },
    { path: '/posts/:id', element: wrap(PostPage) },
    { path: '/saved', element: wrap(SavedPostsPage) },
    { path: '/settings', element: wrap(SettingsPage) },
    { path: '/reports', element: wrap(ReportsPage) },
    { path: '/moderation', element: wrap(ModerationPage) },
    { path: '/', element: wrap(FeedPage) },
    { path: '/travel', element: wrap(TravelPage), children: [
      { index: true, element: <Navigate to="/travel/trips" replace/> },
      { path: 'trips', element: wrap(TripsPage) },
      { path: 'routes', element: wrap(RoutesPage) },
      { path: 'routes/:id', element: wrap(RoutePage) },
      { path: 'map', element: wrap(MapPage) },
    ] },
    { path: '/trips', element: <LegacyTravelRedirect/> },
    { path: '/communities', element: wrap(CommunitiesPage) },
    { path: '/communities/:id', element: wrap(CommunityPage) },
    { path: '/market', element: wrap(MarketPage) },
    { path: '/routes', element: <LegacyTravelRedirect/> },
    { path: '/routes/:id', element: <LegacyTravelRedirect/> },
    { path: '/messages', element: wrap(MessagesPage) },
    { path: '/messages/:userId', element: wrap(DialogPage) },
    { path: '/map', element: <LegacyTravelRedirect/> },
    { path: '/notifications', element: wrap(NotificationsPage) },
    { path: '/garage/:motorcycleId/maintenance', element: wrap(MaintenancePage) },
    { path: '/garage/:motorcycleId/maintenance/new', element: wrap(MaintenancePage) },
    { path: '/garage/:motorcycleId/maintenance/:recordId/edit', element: wrap(MaintenancePage) },
    { path: '/garage', element: wrap(GaragePage) },
    { path: '/friends', element: wrap(FriendsPage) },
    { path: '/profile', element: wrap(ProfilePage) },
    { path: '/login', element: wrap(AuthPage) },
    { path: '/register', element: wrap(AuthPage) },
    { path: '*', element: <NotFoundPage/> },
  ] },
])
