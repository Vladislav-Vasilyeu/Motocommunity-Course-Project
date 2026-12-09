import { getLocale } from '../shared/i18n'
const en: Record<string,string> = { 'Мои объявления':'My listings', 'У вас пока нет объявлений':'You have no listings yet' }
export const marketText = (key:string) => getLocale() === 'en' ? en[key] ?? key : key
