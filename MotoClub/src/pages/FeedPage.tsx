import './reference-social.css'
import { Link } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { PostsFeed } from '../features/posts'
import { p } from '../features/posts/copy'
import { useLocale } from '../shared/i18n'
import { PageTitle } from '../shared/ui'
import Icon from '../shared/Icon'

export default function FeedPage({saved=false}:{saved?:boolean}={}){useLocale();const {user}=useAuth();return <><div className="mc-social-heading"><PageTitle eyebrow="MOTO CLUB" title={p('Лента')} description={p('Люди, истории и поводы выехать.')} action={user&&<Link className="button button-primary" to="/posts/new"><Icon name="plus"/>{p('Новая публикация')}</Link>}/></div>{!user&&!saved&&<section className="mc-feed-hero"><p className="eyebrow">MOTO CLUB</p><h2>{p('Пульс дороги')}</h2><p>{p('Люди, истории и поводы выехать.')}</p><Link className="button button-primary" to="/register">{p('Регистрация')}</Link></section>}<PostsFeed saved={saved}/></>}
