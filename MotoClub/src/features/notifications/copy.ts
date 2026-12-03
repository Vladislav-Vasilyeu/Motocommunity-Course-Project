import { getLocale } from '../../shared/i18n'
const en: Record<string, string> = {
  'Публикация клуба ожидает проверки': 'Club post awaiting review',
  'Очистить':'Clear', 'Очистить историю уведомлений? Сообщения и заявки останутся.':'Clear notification history? Messages and requests will be kept.',
  'Показать ещё': 'Load more',
  'Уведомления': 'Notifications', 'Прочитать все': 'Mark all read', 'Прочитано': 'Read',
  'Отметить прочитанным': 'Mark as read', 'Пока нет уведомлений': 'No notifications yet',
  'Загружаем…': 'Loading…', 'Повторить': 'Retry', 'Закрыть': 'Close', 'Открыть': 'Open',
  'Ответить': 'Reply', 'Ответ': 'Reply', 'Отправить': 'Send', 'Отправляем…': 'Sending…',
  'Ответ в группу': 'Reply to group',
  'Ответ отправлен': 'Reply sent', 'Отмена': 'Cancel', 'Новая заявка в друзья': 'New friend request',
  'Заявка в друзья принята': 'Friend request accepted', 'Новое сообщение': 'New message',
  'Сообщение в группе': 'Group message', 'Заявка на вступление в клуб': 'Club membership request',
  'Заявка в клуб принята': 'Club membership approved', 'Заявка в клуб отклонена': 'Club membership declined',
  'Новое событие': 'New activity', 'Не удалось загрузить уведомления': 'Could not load notifications',
}
export const noticeText = (key: string) => getLocale() === 'en' ? en[key] ?? key : key
export const noticeTitles: Record<string, string> = {
  FRIEND_REQUEST: 'Новая заявка в друзья', FRIEND_REQUEST_ACCEPTED: 'Заявка в друзья принята',
  NEW_MESSAGE: 'Новое сообщение', GROUP_MESSAGE: 'Сообщение в группе',
  COMMUNITY_JOIN_REQUEST: 'Заявка на вступление в клуб', COMMUNITY_JOIN_ACCEPTED: 'Заявка в клуб принята',
  COMMUNITY_JOIN_DECLINED: 'Заявка в клуб отклонена',
  COMMUNITY_POST_REVIEW: 'Публикация клуба ожидает проверки',
}
