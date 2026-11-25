import { useState, useEffect, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api,getErrorMessage } from '../../shared/api'
import { useLocale } from '../../shared/i18n'
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui'
import { useAuth } from '../auth/AuthProvider'
import PostEditor from './PostEditor'
import PostCard from './PostCard'
import type { RichPost } from './types'
import { p } from './copy'

export function PostsFeed({communityId,saved=false,canPost=true}:{communityId?:string;saved?:boolean;canPost?:boolean}) {
  useLocale();const {user}=useAuth();const [params]=useSearchParams()
  const [rows,setRows]=useState<RichPost[]>([]),[search,setSearch]=useState(''),[draft,setDraft]=useState(''),[following,setFollowing]=useState(false),[page,setPage]=useState(1),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const requestId=useRef(0)
  const load=useCallback(async()=>{const current=++requestId.current;setLoading(true);setError('');if(page===1)setRows([]);try{const query=new URLSearchParams({search,page:String(page)});if(communityId)query.set('communityId',communityId);if(saved)query.set('saved','1');if(following)query.set('following','1');const data=await api<{posts:RichPost[];hasMore:boolean}>(`/api/posts?${query}`);if(current!==requestId.current)return;setRows(prev=>page===1?data.posts:[...prev,...data.posts.filter(post=>!prev.some(old=>old.id===post.id))]);setMore(data.hasMore)}catch(err){if(current===requestId.current)setError(getErrorMessage(err))}finally{if(current===requestId.current)setLoading(false)}},[search,page,communityId,saved,following,user?.id])
  useEffect(()=>{void load();return()=>{requestId.current++}},[load])
  return <>{!saved&&canPost&&(user?<details className="panel mc-compose" open={params.get('compose')==='1'?true:undefined}><summary>{p('Новая публикация')}</summary><PostEditor communityId={communityId} onSaved={post=>{setRows(items=>[post,...items]);setPage(1)}}/></details>:<p className="callout">{p('Войдите, чтобы опубликовать запись.')} <Link to="/login">{p('Войти')}</Link></p>)}<form className="mc-post-search panel" onSubmit={event=>{event.preventDefault();setSearch(draft);setPage(1)}}><label>{p('Поиск')}<input type="search" maxLength={200} value={draft} onChange={event=>setDraft(event.target.value)}/></label><button className="button button-primary">{p('Найти')}</button>{user&&!saved&&!communityId&&<label><select aria-label={p('Лента')} value={following?'following':'all'} onChange={event=>{setFollowing(event.target.value==='following');setPage(1)}}><option value="all">{p('Все')}</option><option value="following">{p('Подписки')}</option></select></label>}{user&&!saved&&<Link className="button button-quiet" to="/saved">{p('Сохранённое')}</Link>}</form>{error&&<ErrorState message={error} onRetry={load}/>}<div className="post-list mc-post-list">{rows.map(post=><PostCard key={post.id} post={post} onChange={next=>setRows(items=>saved&&!next.isSaved?items.filter(item=>item.id!==next.id):items.map(item=>item.id===next.id?next:item))} onDelete={id=>setRows(items=>items.filter(item=>item.id!==id))}/>)}</div>{loading?<LoadingState/>:!rows.length&&!error?<EmptyState title={p('Пока нет публикаций')} description={p('Опубликуйте первую запись.')}/>:null}{more&&<button className="button button-quiet" disabled={loading} onClick={()=>setPage(value=>value+1)}>{p('Ещё')}</button>}</>
}
export function CommunityPosts({communityId,canPost=true}:{communityId:string;canPost?:boolean}) {return <PostsFeed communityId={communityId} canPost={canPost}/>}
export { PostCard }
export type { RichPost } from './types'
