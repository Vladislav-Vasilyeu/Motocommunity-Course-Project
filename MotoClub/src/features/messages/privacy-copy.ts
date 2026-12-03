import { getLocale } from '../../shared/i18n'
export const chatPrivacyText = (key:string) => getLocale() === 'en' ? ({'Собеседник ограничил новые сообщения. Добавьте его в друзья, чтобы начать разговор.':'This person restricts new messages. Add them as a friend to start a conversation.'} as Record<string,string>)[key] ?? key : key
