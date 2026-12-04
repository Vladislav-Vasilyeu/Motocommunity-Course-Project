import {getLocale,t} from '../shared/i18n'
const english:Record<string,string>={
 '← Назад':'← Back',
 'Объявление недоступно':'Listing unavailable',
 'Редактировать маршрут':'Edit route',
 'Редактировать поездку':'Edit trip',
 'Добавить место':'Add place',
 'Редактировать место':'Edit place',
}
export const entityText:typeof t=(key,params)=>getLocale()==='en'&&english[key]?english[key]:t(key,params)
