import Icon from '../../shared/Icon'

const paths: Record<string, string> = {
  LIKE: 'M7 10v11H3V10h4Zm0 0 5-8c2 0 3 1 2 5l-1 3h6a2 2 0 0 1 2 2l-2 7a3 3 0 0 1-3 2H7',
  DISLIKE: 'M7 10v11H3V10h4Zm0 0 5-8c2 0 3 1 2 5l-1 3h6a2 2 0 0 1 2 2l-2 7a3 3 0 0 1-3 2H7',
  lock: 'M6 10h12v11H6V10Zm3 0V6a3 3 0 0 1 6 0v4',
}

export default function PostIcon({name}:{name:string}) {
  if (!paths[name]) return <Icon name={name} size={18}/>
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} transform={name==='DISLIKE'?'rotate(180 12 12)':undefined}/></svg>
}
