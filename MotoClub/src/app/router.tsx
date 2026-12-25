import { lazy, Suspense } from 'react'
import { createBrowserRouter, Link, Navigate, useLocation } from 'react-router'
import AppLayout from './AppLayout'
import { useLocale } from '../shared/i18n'
const SupportPage = lazy(() => import('../pages/SupportPage'))
const BlockedAccountPage = lazy(() => import('../pages/BlockedAccountPage'))
const AdminSupportPage = lazy(() => import('../pages/AdminSupportPage'))
const AdminPage = lazy(() => import('../pages/AdminPage'))
const GroupEditorPage = lazy(() => import('../pages/GroupEditorPage'))
const GroupSettingsPage = lazy(() => import('../pages/GroupSettingsPage'))
const GroupChatPage = lazy(() => import('../pages/GroupChatPage'))
const UserPage = lazy(() => import('../pages/UserPage'))
const SearchPage = lazy(() => import('../pages/SearchPage'))
const PostPage = lazy(() => import('../pages/PostPage'))
const SavedPostsPage = lazy(() => import('../pages/SavedPostsPage'))

const SettingsPage = lazy(() => import('../pages/SettingsPage'))
const ReportsPage = lazy(() => import('../pages/ReportsPage'))
const ModerationPage = lazy(() => import('../pages/ModerationPage'))
const MaintenancePage = lazy(() => import('../pages/MaintenancePage'))
const FeedPage = lazy(() => import('../pages/FeedPage'))
const TravelPage = lazy(() => import('../pages/TravelPage'))
const TripsPage = lazy(() => import('../pages/TripsPage'))
const CommunitiesPage = lazy(() => import('../pages/CommunitiesPage'))
const CommunityPage = lazy(() => import('../pages/CommunityPage'))
const MarketPage = lazy(() => import('../pages/MarketPage'))
const RoutesPage = lazy(() => import('../pages/RoutesPage'))
const RoutePage = lazy(() => import('../pages/RoutePage'))
const MessagingLayout = lazy(() => import('../features/messages/MessagingLayout'))
const MessagesPage = lazy(() => import('../pages/MessagesPage'))
const DialogPage = lazy(() => import('../pages/DialogPage'))
const MapPage = lazy(() => import('../pages/MapPage'))
const GaragePage = lazy(() => import('../pages/GaragePage'))
const FriendsPage = lazy(() => import('../pages/FriendsPage'))
const ProfilePage = lazy(() => import('../pages/ProfilePage'))
const AuthPage = lazy(() => import('../pages/AuthPage'))

const ListingEditorPage = lazy(() => import('../pages/ListingEditorPage'))
const GarageEditorPage = lazy(() => import('../pages/GarageEditorPage'))
const ProfileSettingsPage = lazy(() => import('../pages/ProfileSettingsPage'))
const ClubEditorPage = lazy(() => import('../pages/ClubEditorPage'))
const ClubEventEditorPage = lazy(() => import('../pages/ClubEventEditorPage'))
const RouteEditorPage = lazy(() => import('../pages/RouteEditorPage'))
const TripEditorPage = lazy(() => import('../pages/TripEditorPage'))
const PlaceEditorPage = lazy(() => import('../pages/PlaceEditorPage'))
const SecuritySettingsPage = lazy(() => import('../pages/SecuritySettingsPage'))
const ForgotPasswordPage = lazy(() => import('../pages/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('../pages/ResetPasswordPage'))
const PostEditorPage = lazy(() => import('../pages/PostEditorPage'))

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
    { path: '/posts/new', element: wrap(PostEditorPage) },
    { path: '/posts/:id/edit', element: wrap(PostEditorPage) },
    { path: '/market/new', element: wrap(ListingEditorPage) },
    { path: '/market/:id/edit', element: wrap(ListingEditorPage) },
    { path: '/garage/new', element: wrap(GarageEditorPage) },
    { path: '/garage/:id/edit', element: wrap(GarageEditorPage) },
    { path: '/communities/new', element: wrap(ClubEditorPage) },
    { path: '/communities/:id/edit', element: wrap(ClubEditorPage) },
    { path: '/communities/:id/events/new', element: wrap(ClubEventEditorPage) },
    { path: '/communities/:id/events/:eventId/edit', element: wrap(ClubEventEditorPage) },
    { path: '/settings/profile', element: wrap(ProfileSettingsPage) },
    { path: '/settings/security', element: wrap(SecuritySettingsPage) },
    { path: '/forgot-password', element: wrap(ForgotPasswordPage) },
    { path: '/reset-password', element: wrap(ResetPasswordPage) },
    { path: '/support', element: wrap(SupportPage) },
    { path: '/blocked', element: wrap(BlockedAccountPage) },
    { path: '/admin/support', element: wrap(AdminSupportPage) },
    { path: '/admin', element: wrap(AdminPage) },
    { path: '/groups/new', element: wrap(GroupEditorPage) },
    { path: '/groups/:groupId/settings', element: wrap(GroupSettingsPage) },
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
      { path: 'routes/new', element: wrap(RouteEditorPage) },
      { path: 'routes/:id/edit', element: wrap(RouteEditorPage) },
      { path: 'trips/new', element: wrap(TripEditorPage) },
      { path: 'trips/:id/edit', element: wrap(TripEditorPage) },
      { path: 'places/new', element: wrap(PlaceEditorPage) },
      { path: 'places/:id/edit', element: wrap(PlaceEditorPage) },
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
    { element: wrap(MessagingLayout), children: [
      { path: '/messages', element: wrap(MessagesPage) },
      { path: '/messages/:userId', element: wrap(DialogPage) },
      { path: '/groups/:groupId', element: wrap(GroupChatPage) },
    ] },
    { path: '/map', element: <LegacyTravelRedirect/> },
    { path: '/notifications', element: <Navigate to="/?notifications=1" replace/> },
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
