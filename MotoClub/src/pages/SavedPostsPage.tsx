import { PostsFeed } from '../features/posts'
import { p } from '../features/posts/copy'
import { useLocale } from '../shared/i18n'
import { LoadingState, PageTitle, SignInRequired } from '../shared/ui'
import { useAuth } from '../features/auth/AuthProvider'
export default function SavedPostsPage(){useLocale();const {user,loading}=useAuth();return <><PageTitle eyebrow="MOTO CLUB" description="" title={p('Сохранённое')}/>{loading?<LoadingState/>:user?<PostsFeed saved/>:<SignInRequired description="Войдите, чтобы увидеть сохранённые публикации."/>}</>}
