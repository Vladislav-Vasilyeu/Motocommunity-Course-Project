import './reference-account.css'
import Avatar from '../shared/Avatar'
import ProfileCoverImage from '../features/profile/ProfileCoverImage'
import { PostsFeed } from '../features/posts'
import { p } from '../features/posts/copy'
import { t, useLocale } from '../shared/i18n'
import { Link } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { LoadingState, PageTitle } from '../shared/ui'

export default function ProfilePage() {
  useLocale()
  const {user,loading:authLoading}=useAuth()
  if (authLoading) return <LoadingState label={t("Проверяю вход…")}/>
  return <div className="mc-account-page mc-profile-page">{!user ? <><PageTitle eyebrow={t("Аккаунт")} title={t("Профиль")} description={t("Войдите, чтобы управлять своим профилем.")}/><div className="panel callout"><Link to="/login">{t("Войти")}</Link> {' '}{t("или")}{' '}<Link to="/register">{t("создать аккаунт")}</Link>.</div></> : <>
    <PageTitle eyebrow={t("Аккаунт")} title={t("Профиль")} description={t("Информация, которую видят другие участники MotoClub.")} action={<Link className="button button-primary" to="/settings/profile">{t("Редактировать профиль")}</Link>}/>
    <section className="panel mc-profile-summary">
      <ProfileCoverImage url={user.profile?.coverUrl}/>
      <div className="mc-profile-identity"><Avatar name={user.displayName} url={user.profile?.avatarUrl} className="mc-profile-avatar"/><h2>{user.displayName}</h2><p className="muted">{[user.profile?.city, user.profile?.ridingStyle].filter(Boolean).join(' · ')}</p>{user.profile?.bio && <p className="mc-profile-bio">{user.profile.bio}</p>}<div className="mc-account-links"><Link className="button button-secondary" to="/garage">{t("Открыть гараж")}</Link><Link className="button button-secondary" to="/friends">{t("Друзья")}</Link><Link className="button button-quiet" to="/settings">{t("Настройки")}</Link></div></div>
    </section>
    <section aria-labelledby="profile-posts-title"><h2 id="profile-posts-title">{p('Мои публикации')}</h2><PostsFeed authorId={user.id}/></section>
  </>}</div>
}
