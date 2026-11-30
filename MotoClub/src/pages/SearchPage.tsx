import { useSearchParams } from 'react-router'
import { useLocale } from '../shared/i18n'
import { useAuth } from '../features/auth/AuthProvider'
import { usePageResource } from './usePageResource'
import { ErrorState, LoadingState, PageTitle } from '../shared/ui'
import { SearchGroups, type SearchResults } from '../features/search/HeaderSearch'
export default function SearchPage(){
 const {locale,t}=useLocale();const {user}=useAuth();const [params]=useSearchParams();const q=params.get('q')?.trim()??''
 const data=usePageResource<SearchResults>(q.length>=2?`/api/search?q=${encodeURIComponent(q)}`:null,user?.id)
 return <><PageTitle eyebrow="Moto Club" title={t('Поиск')} description={q?`${locale==='en'?'Results for':'Результаты по запросу'} «${q}»`:(locale==='en'?'Use the search field in the header':'Введите запрос в поисковую строку в шапке сайта')}/>{data.loading&&<LoadingState/>}{data.error&&<ErrorState message={data.error} onRetry={data.reload}/>} {data.data&&<div className="panel" style={{padding:20}}><SearchGroups data={data.data}/></div>}</>
}
