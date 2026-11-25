import { PostsFeed } from '../features/posts'
import { p } from '../features/posts/copy'
import { useLocale } from '../shared/i18n'
import { PageTitle } from '../shared/ui'
export default function SavedPostsPage(){useLocale();return <><PageTitle eyebrow="MOTO CLUB" description="" title={p('Сохранённое')}/><PostsFeed saved/></>}
