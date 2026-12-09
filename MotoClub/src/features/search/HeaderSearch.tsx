import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLocale } from '../../shared/i18n'
import { useAuth } from '../auth/AuthProvider'
import Avatar from '../../shared/Avatar'
import Icon from '../../shared/Icon'
import { useDebouncedValue, usePageResource } from '../../pages/usePageResource'
import './search.css'
export type SearchResults = {
 users: {id:string;displayName:string;isFriend?:boolean;profile?:{avatarUrl?:string|null}|null}[]
 communities:{id:string;name:string;description:string;avatarUrl?:string|null}[]
 routes:{id:string;title:string;description?:string|null}[]
}
export function SearchGroups({data,compact=false,onChoose}:{data:SearchResults;compact?:boolean;onChoose?:()=>void}){
 const {locale}=useLocale();const en=locale==='en'
 const groups=[
 {label:en?'People':'Люди',items:data.users.map(u=>({id:u.id,title:u.displayName,detail:u.isFriend?(en?'Friend':'У вас в друзьях'):'',url:u.profile?.avatarUrl,to:`/users/${u.id}`}))},
 {label:en?'Clubs':'Клубы',items:data.communities.map(c=>({id:c.id,title:c.name,detail:c.description,url:c.avatarUrl,to:`/communities/${c.id}`}))},
 {label:en?'Routes':'Маршруты',items:(data.routes??[]).map(r=>({id:r.id,title:r.title,detail:r.description,url:undefined,to:`/travel/routes/${r.id}`}))}]
 return <>{groups.map(g=><section className="mc-search-group" key={g.label}><h2>{g.label}</h2>{!g.items.length?<p className="muted">{en?'No results':'Ничего не найдено'}</p>:g.items.slice(0,compact?3:undefined).map(item=><Link className="mc-search-result" to={item.to} key={item.id} onClick={onChoose}><Avatar name={item.title} url={item.url}/><span><strong>{item.title}</strong>{item.detail&&<small>{item.detail}</small>}</span></Link>)}</section>)}</>
}
export default function HeaderSearch(){
 const {locale}=useLocale();const en=locale==='en';const {user}=useAuth();const navigate=useNavigate()
 const [query,setQuery]=useState('');const [open,setOpen]=useState(false)
 const q=useDebouncedValue(query.trim());const ref=useRef<HTMLDivElement>(null);const input=useRef<HTMLInputElement>(null)
 const result=usePageResource<SearchResults>(q.length>=2?`/api/search?q=${encodeURIComponent(q)}`:null,user?.id)
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))setOpen(false)};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close)},[])
 return <div className="mc-header-search" ref={ref} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setOpen(false)}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();input.current?.focus();setOpen(false)}if((e.key==='ArrowDown'||e.key==='ArrowUp')&&open){const items=Array.from(ref.current?.querySelectorAll<HTMLAnchorElement>('.mc-search-result')??[]);const index=items.indexOf(document.activeElement as HTMLAnchorElement);const next=e.key==='ArrowDown'?items[Math.min(index+1,items.length-1)]:items[index-1];if(next){e.preventDefault();next.focus()}else if(e.key==='ArrowUp'&&index===0){e.preventDefault();input.current?.focus()}}}}>
 <form role="search" onSubmit={e=>{e.preventDefault();if(query.trim().length>=2){setOpen(false);navigate(`/search?q=${encodeURIComponent(query.trim())}`)}}}><Icon name="search"/><input ref={input} type="search" aria-label={en?'Search people, clubs and routes':'Поиск людей, клубов и маршрутов'} placeholder={en?'Search Moto Club':'Поиск в Moto Club'} value={query} onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true)}}/></form>
 {open&&<div className="mc-search-popover" aria-label={en?'Search results':'Результаты поиска'}>{query.trim().length<2?<p className="muted">{en?'Enter at least two characters':'Введите минимум два символа'}</p>:q!==query.trim()||result.loading?<p role="status">{en?'Searching…':'Ищем…'}</p>:result.error?<><p role="alert">{result.error}</p><button onClick={result.reload}>{en?'Retry':'Повторить'}</button></>:result.data&&<><SearchGroups data={result.data} compact onChoose={()=>setOpen(false)}/><Link className="mc-search-all" to={`/search?q=${encodeURIComponent(q)}`} onClick={()=>setOpen(false)}>{en?'All results':'Все результаты'}</Link></>}</div>}
 </div>
}
