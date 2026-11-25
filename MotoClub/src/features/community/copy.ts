import { getLocale } from '../../shared/i18n'
export const clubText = (ru: string, en: string) => getLocale() === 'en' ? en : ru
