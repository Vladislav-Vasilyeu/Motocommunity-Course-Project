import { useState, useEffect, useCallback, useRef } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useRealtimeEvent } from '../realtime/useRealtimeEvent'
import { api,getErrorMessage } from '../../shared/api'
import { useLocale } from '../../shared/i18n'
import { EmptyState, ErrorState, LoadingState, SignInRequired } from '../../shared/ui'
import { useAuth } from '../auth/AuthProvider'
import PostCard from './PostCard'
import type { RichPost } from './types'
import { p } from './copy'
import Icon from '../../shared/Icon'
import './posts.css'

type PostsFeedProps = { communityId?: string; authorId?: string; saved?: boolean; canPost?: boolean; canReview?: boolean }

export function PostsFeed(props: PostsFeedProps) {
  const { user } = useAuth()
  return <PostsFeedContent key={JSON.stringify([props.authorId, props.communityId, props.saved, user?.id])} {...props}/>
}

function PostsFeedContent({communityId,authorId,saved=false,canPost=true,canReview=false}:PostsFeedProps) {
  useLocale();const {user,loading:authLoading}=useAuth()
  const [rows,setRows]=useState<RichPost[]>([]),[search,setSearch]=useState(''),[draft,setDraft]=useState(''),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const requestId=useRef(0)
  const [params,setParams]=useSearchParams()
  const requestedView=params.get('posts')
  const globalFeed=!communityId&&!authorId
  const following=globalFeed&&!saved&&requestedView==='following'
  const clubView = communityId && requestedView==='review' && canReview ? 'review' : communityId && requestedView==='mine' && canPost ? 'mine' : communityId && requestedView==='saved' ? 'saved' : 'published'
  const location=useLocation()
  const scrolledLocation=useRef<string|null>(null)
  const activeView=communityId?clubView:saved?'saved':following?'following':'published'
  const [pagination,setPagination]=useState({view:activeView,page:1})
  const page=pagination.view===activeView?pagination.page:1
  function setPage(value:number|((previous:number)=>number)){setPagination(previous=>({view:activeView,page:typeof value==='function'?value(previous.view===activeView?previous.page:1):value}))}
  useEffect(()=>{setPagination({view:activeView,page:1})},[activeView])
  useEffect(()=>{if(communityId&&clubView==='review'&&!loading&&location.hash==='#club-posts'&&scrolledLocation.current!==location.key){scrolledLocation.current=location.key;document.getElementById('club-posts')?.scrollIntoView({block:'start'})}},[communityId,clubView,loading,location.hash,location.key])
  function setClubView(view:'published'|'saved'|'mine'|'review') {
    if(!communityId)return
    const next=new URLSearchParams(params)
    if(view==='published')next.delete('posts');else next.set('posts',view)
    setParams(next,{replace:true,preventScrollReset:true})
  }
  const savedOnly=saved||Boolean(communityId&&clubView==='saved')
  const load=useCallback(async(keepRows=false)=>{const current=++requestId.current;setLoading(true);setError('');if(page===1&&!keepRows)setRows([]);try{const query=new URLSearchParams({search,page:String(page)});if(communityId)query.set('communityId',communityId);if(authorId)query.set('authorId',authorId);if(savedOnly)query.set('saved','1');if(following)query.set('following','1');if(communityId&&clubView==='mine')query.set('submissions','1');if(communityId&&clubView==='review')query.set('review','1');const data=await api<{posts:RichPost[];hasMore:boolean}>(`/api/posts?${query}`);if(current!==requestId.current)return;setRows(prev=>page===1?data.posts:[...prev,...data.posts.filter(post=>!prev.some(old=>old.id===post.id))]);setMore(data.hasMore)}catch(err){if(current===requestId.current)setError(getErrorMessage(err))}finally{if(current===requestId.current)setLoading(false)}},[search,page,communityId,authorId,savedOnly,following,clubView,user?.id])
  const needsSignIn=(savedOnly||following)&&!user
  useEffect(()=>{if(!needsSignIn&&!authLoading)void load();return()=>{requestId.current++}},[load,needsSignIn,authLoading])
  useRealtimeEvent('notification',()=>{if(communityId&&canReview&&clubView==='review')void load(true)})
  useRealtimeEvent('realtime:refresh',()=>{if(communityId&&page===1)void load(true)})
  return <div className="mc-feed" id={communityId?'club-posts':undefined}>
    <div className="mc-feed-toolbar">
      {!authorId&&<div className="mc-feed-tabs" role="group" aria-label={p('Лента')}>
        {globalFeed?<Link to="/" aria-current={!following&&!saved?'page':undefined}>{p('Все')}</Link>:<button type="button" aria-pressed={clubView==='published'} onClick={()=>{setClubView('published');setPage(1)}}>{p('Все')}</button>}
        {globalFeed&&(user||saved||following)&&<Link to="/?posts=following" aria-current={following?'page':undefined}>{p('Подписки')}</Link>}
        {globalFeed&&(user||saved||following)?<Link to="/saved" aria-current={saved?'page':undefined}>{p('Сохранённое')}</Link>:communityId&&user&&!saved?<button type="button" aria-pressed={clubView==='saved'} onClick={()=>{setClubView('saved');setPage(1)}}>{p('Сохранённое')}</button>:null}
        {communityId&&user&&canPost&&<button type="button" aria-pressed={clubView==='mine'} onClick={()=>{setClubView('mine');setPage(1)}}>{p('Мои заявки')}</button>}
        {communityId&&canReview&&<button type="button" aria-pressed={clubView==='review'} onClick={()=>{setClubView('review');setPage(1)}}>{p('На проверке')}</button>}
      </div>}
      {!needsSignIn&&<form className="mc-feed-search" role="search" onSubmit={event=>{event.preventDefault();setSearch(draft);setPage(1)}}>
        <input type="search" aria-label={p('Поиск публикаций')} placeholder={p('Поиск публикаций')} maxLength={200} value={draft} onChange={event=>setDraft(event.target.value)}/>
        <button type="submit" className="button button-secondary" aria-label={p('Найти')} title={p('Найти')}><Icon name="search"/></button>
      </form>}
    </div>
    {authLoading?<LoadingState/>:needsSignIn?<SignInRequired description={p(savedOnly?'Войдите, чтобы увидеть сохранённые публикации.':'Войдите, чтобы увидеть публикации подписок.')}/>:<>
    {!savedOnly&&(!communityId||clubView==='published')&&canPost&&(!authorId||authorId===user?.id)&&(user?<Link to={`/posts/new${communityId?`?communityId=${encodeURIComponent(communityId)}`:authorId?`?authorId=${encodeURIComponent(authorId)}`:''}`} className="panel mc-compose mc-feed-compose mc-compose-link">
      <span className="mc-compose-plus"><Icon name="plus" size={22}/></span><span>{p('Что хотите рассказать другим райдерам?')}</span><span className="mc-compose-label">{p('Новая публикация')}</span>
    </Link>:<p className="callout mc-feed-login">{p('Войдите, чтобы опубликовать запись.')} <Link to="/login">{p('Войти')}</Link></p>)}
    {error&&<ErrorState message={error} onRetry={load}/>}
    <div className="post-list mc-post-list" aria-busy={loading}>{rows.map(post=><PostCard key={post.id} post={post} onChange={next=>setRows(items=>((savedOnly&&!next.isSaved)||(communityId&&clubView==='review'&&next.moderationStatus!=='PENDING'))?items.filter(item=>item.id!==next.id):items.map(item=>item.id===next.id?next:item))} onDelete={id=>setRows(items=>items.filter(item=>item.id!==id))}/>)}</div>
    {loading?<LoadingState/>:!rows.length&&!error?<EmptyState title={p(communityId&&savedOnly?'В этом клубе пока нет сохранённых публикаций':savedOnly?'Нет сохранённых публикаций':communityId&&clubView==='review'?'Нет публикаций на проверке':communityId&&clubView==='mine'?'Вы ещё не отправляли публикации':'Пока нет публикаций')} description={p(search?'Попробуйте другой запрос.':communityId&&savedOnly?'Сохраняйте публикации клуба, чтобы вернуться к ним здесь.':savedOnly?'Сохраняйте интересные публикации, чтобы вернуться к ним здесь.':communityId&&clubView==='review'?'Новые публикации участников появятся здесь.':communityId&&clubView==='mine'?'Здесь будут ваши публикации клуба и решения модерации.':authorId&&authorId!==user?.id?'Здесь появятся доступные вам публикации пользователя.':'Опубликуйте первую запись.')} action={communityId&&savedOnly?<button type="button" className="button button-secondary" onClick={()=>{setClubView('published');setPage(1)}}>{p('Все публикации')}</button>:undefined}/>:null}
    {more&&<button className="button button-secondary mc-feed-more" disabled={loading} onClick={()=>setPage(value=>value+1)}>{p('Ещё')}</button>}
    </>}
  </div>
}
export function CommunityPosts({communityId,canPost=true,canReview=false}:{communityId:string;canPost?:boolean;canReview?:boolean}) {return <PostsFeed communityId={communityId} canPost={canPost} canReview={canReview}/>}
export { PostCard }
export type { RichPost } from './types'
