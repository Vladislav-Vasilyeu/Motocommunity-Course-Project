import { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router'
import { api,getErrorMessage } from '../../shared/api'
import { useLocale } from '../../shared/i18n'
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui'
import { useAuth } from '../auth/AuthProvider'
import PostCard from './PostCard'
import type { RichPost } from './types'
import { p } from './copy'
import Icon from '../../shared/Icon'
import './posts.css'

type PostsFeedProps = { communityId?: string; authorId?: string; saved?: boolean; canPost?: boolean }

export function PostsFeed(props: PostsFeedProps) {
  const { user } = useAuth()
  return <PostsFeedContent key={JSON.stringify([props.authorId, props.communityId, props.saved, user?.id])} {...props}/>
}

function PostsFeedContent({communityId,authorId,saved=false,canPost=true}:PostsFeedProps) {
  useLocale();const {user}=useAuth()
  const [rows,setRows]=useState<RichPost[]>([]),[search,setSearch]=useState(''),[draft,setDraft]=useState(''),[following,setFollowing]=useState(false),[page,setPage]=useState(1),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const requestId=useRef(0)
  const [clubSaved,setClubSaved]=useState(false)
  const savedOnly=saved||Boolean(communityId&&clubSaved)
  const load=useCallback(async()=>{const current=++requestId.current;setLoading(true);setError('');if(page===1)setRows([]);try{const query=new URLSearchParams({search,page:String(page)});if(communityId)query.set('communityId',communityId);if(authorId)query.set('authorId',authorId);if(savedOnly)query.set('saved','1');if(following)query.set('following','1');const data=await api<{posts:RichPost[];hasMore:boolean}>(`/api/posts?${query}`);if(current!==requestId.current)return;setRows(prev=>page===1?data.posts:[...prev,...data.posts.filter(post=>!prev.some(old=>old.id===post.id))]);setMore(data.hasMore)}catch(err){if(current===requestId.current)setError(getErrorMessage(err))}finally{if(current===requestId.current)setLoading(false)}},[search,page,communityId,authorId,savedOnly,following,user?.id])
  useEffect(()=>{void load();return()=>{requestId.current++}},[load])
  return <div className="mc-feed">
    <div className="mc-feed-toolbar">
      {!authorId&&<div className="mc-feed-tabs" role="group" aria-label={p('Лента')}>
        <button type="button" aria-pressed={!following&&!(communityId&&savedOnly)} onClick={()=>{setFollowing(false);setClubSaved(false);setPage(1)}}>{p('Все')}</button>
        {user&&!saved&&!communityId&&<button type="button" aria-pressed={following} onClick={()=>{setFollowing(true);setPage(1)}}>{p('Подписки')}</button>}
        {user&&!saved&&(communityId?<button type="button" aria-pressed={clubSaved} onClick={()=>{setClubSaved(true);setPage(1)}}>{p('Сохранённое')}</button>:<Link to="/saved">{p('Сохранённое')}</Link>)}
      </div>}
      <form className="mc-feed-search" role="search" onSubmit={event=>{event.preventDefault();setSearch(draft);setPage(1)}}>
        <input type="search" aria-label={p('Поиск публикаций')} placeholder={p('Поиск публикаций')} maxLength={200} value={draft} onChange={event=>setDraft(event.target.value)}/>
        <button type="submit" className="button button-secondary" aria-label={p('Найти')} title={p('Найти')}><Icon name="search"/></button>
      </form>
    </div>
    {!savedOnly&&canPost&&(!authorId||authorId===user?.id)&&(user?<Link to={`/posts/new${communityId?`?communityId=${encodeURIComponent(communityId)}`:authorId?`?authorId=${encodeURIComponent(authorId)}`:''}`} className="panel mc-compose mc-feed-compose mc-compose-link">
      <span className="mc-compose-plus"><Icon name="plus" size={22}/></span><span>{p('Что хотите рассказать другим райдерам?')}</span><span className="mc-compose-label">{p('Новая публикация')}</span>
    </Link>:<p className="callout mc-feed-login">{p('Войдите, чтобы опубликовать запись.')} <Link to="/login">{p('Войти')}</Link></p>)}
    {error&&<ErrorState message={error} onRetry={load}/>}
    <div className="post-list mc-post-list" aria-busy={loading}>{rows.map(post=><PostCard key={post.id} post={post} onChange={next=>setRows(items=>savedOnly&&!next.isSaved?items.filter(item=>item.id!==next.id):items.map(item=>item.id===next.id?next:item))} onDelete={id=>setRows(items=>items.filter(item=>item.id!==id))}/>)}</div>
    {loading?<LoadingState/>:!rows.length&&!error?<EmptyState title={p(communityId&&savedOnly?'В этом клубе пока нет сохранённых публикаций':'Пока нет публикаций')} description={p(search?'Попробуйте другой запрос.':communityId&&savedOnly?'Сохраняйте публикации клуба, чтобы вернуться к ним здесь.':authorId&&authorId!==user?.id?'Здесь появятся доступные вам публикации пользователя.':'Опубликуйте первую запись.')} action={communityId&&savedOnly?<button type="button" className="button button-secondary" onClick={()=>{setClubSaved(false);setPage(1)}}>{p('Все публикации')}</button>:undefined}/>:null}
    {more&&<button className="button button-secondary mc-feed-more" disabled={loading} onClick={()=>setPage(value=>value+1)}>{p('Ещё')}</button>}
  </div>
}
export function CommunityPosts({communityId,canPost=true}:{communityId:string;canPost?:boolean}) {return <PostsFeed communityId={communityId} canPost={canPost}/>}
export { PostCard }
export type { RichPost } from './types'
