import { getLocale } from '../../shared/i18n'
const en: Record<string, string> = {
  'Лайк': 'Like', 'Дизлайк': 'Dislike', 'Реакции': 'Reactions',
  'Мои публикации': 'My posts',
  'Здесь появятся доступные вам публикации пользователя.': 'This user’s posts that are visible to you will appear here.',
  'Поиск публикаций': 'Search posts', 'Попробуйте другой запрос.': 'Try another search.',
  'Публикация опубликована.': 'Post published.',
  'По настройкам профиля': 'Use profile setting',
  'Публикации': 'Posts', 'Лента': 'Feed', 'Пульс дороги': 'Pulse of the road', 'Люди, истории и поводы выехать.': 'People, stories and reasons to ride.',
  'Все': 'All', 'Подписки': 'Following', 'Сохранённое': 'Saved', 'Поиск': 'Search', 'Найти': 'Search', 'Ещё': 'Load more',
  'Новая публикация': 'New post', 'Изменить публикацию': 'Edit post', 'Текст публикации': 'Post text', 'Опубликовать': 'Publish', 'Сохранить': 'Save', 'Сохраняю…': 'Saving…',
  'Отмена': 'Cancel', 'Редактировать': 'Edit', 'Удалить': 'Delete', 'Удалить публикацию?': 'Delete this post?', 'Видимость': 'Visibility', 'Для всех': 'Public', 'Для друзей': 'Friends', 'Только я': 'Only me',
  'Фото и видео': 'Photos and videos', 'Фото': 'Photos', 'Загружаю…': 'Uploading…', 'Удалить вложение': 'Remove attachment', 'До 8 файлов: фото до 10 МБ, видео до 50 МБ.': 'Up to 8 files: photos up to 10 MB, videos up to 50 MB.',
  'Не более 8 файлов': 'Up to 8 files allowed', 'Фото до 10 МБ, видео до 50 МБ': 'Photos up to 10 MB, videos up to 50 MB',
  'Нравится': 'Like', 'Люблю': 'Love', 'Огонь': 'Fire', 'Убрать реакцию': 'Remove reaction', 'Сохранено': 'Saved',
  'Действия с комментарием': 'Comment actions',
  'Комментарии': 'Comments', 'Комментарий': 'Comment', 'Отправить': 'Send', 'Пока нет комментариев': 'No comments yet', 'Удалить комментарий?': 'Delete this comment?',
  'Пока нет публикаций': 'No posts yet', 'Опубликуйте первую запись.': 'Publish the first post.', 'Войдите, чтобы опубликовать запись.': 'Sign in to publish a post.', 'Войти': 'Sign in',
  'Открыть публикацию': 'Open post', 'Публикация': 'Post', 'Назад в ленту': 'Back to feed', 'Регистрация': 'Register', 'Что хотите рассказать другим райдерам?': 'What would you like to share with other riders?',
}
export function p(key: string) { return getLocale() === 'en' ? en[key] ?? key : key }
