import { useAuth } from '../features/auth/AuthProvider'
import { useState, useCallback, useEffect, useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, getErrorMessage } from '../shared/api'
import { useLocale } from '../shared/i18n'
import { ErrorState, LoadingState, PageTitle } from '../shared/ui'
import { PostCard, type RichPost } from '../features/posts'
import { p } from '../features/posts/copy'
export default function PostPage(){useLocale();const {user}=useAuth();const {id}=useParams();const navigate=useNavigate();const [post,setPost]=useState<RichPost|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);const requestId=useRef(0);const load=useCallback(async()=>{const current=++requestId.current;setLoading(true);setPost(null);setError('');try{const data=await api<{post:RichPost}>(`/api/posts/${id}`);if(current===requestId.current)setPost(data.post)}catch(err){if(current===requestId.current)setError(getErrorMessage(err))}finally{if(current===requestId.current)setLoading(false)}},[id,user?.id]);useEffect(()=>{void load();return()=>{requestId.current++}},[load]);return <><PageTitle eyebrow="MOTO CLUB" description="" title={p('Публикация')} action={<Link to={post?.communityId?`/communities/${post.communityId}`:"/"} className="button button-quiet">{p(post?.communityId?'Назад в клуб':'Назад в ленту')}</Link>}/>{loading?<LoadingState/>:error?<ErrorState message={error} onRetry={load}/>:post&&<PostCard post={post} onChange={setPost} onDelete={()=>navigate(post.communityId?`/communities/${post.communityId}`:'/')} expanded/>}</>}
