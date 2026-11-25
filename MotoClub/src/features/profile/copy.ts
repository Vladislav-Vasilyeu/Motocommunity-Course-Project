import { getLocale } from '../../shared/i18n'
const en: Record<string, string> = {
  'Фото профиля': 'Profile photo', 'Выбрать фото': 'Choose photo', 'Сохранить фото': 'Save photo', 'Удалить фото': 'Remove photo',
  'Отмена': 'Cancel', 'Сохраняю…': 'Saving…', 'Фото сохранено.': 'Photo saved.', 'Фото удалено.': 'Photo removed.',
  'JPEG, PNG, WebP или GIF до 10 МБ.': 'JPEG, PNG, WebP or GIF up to 10 MB.',
  'Выберите JPEG, PNG, WebP или GIF до 10 МБ.': 'Choose a JPEG, PNG, WebP or GIF up to 10 MB.',
}
export function profileCopy(key: string) { return getLocale() === 'en' ? en[key] ?? key : key }
