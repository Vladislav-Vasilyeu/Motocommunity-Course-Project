import { getLocale } from '../../shared/i18n'
const en: Record<string, string> = {
  'Открыть чат клуба': 'Open club chat', 'Вернуться в чат клуба': 'Rejoin club chat',
  'Чат станет доступен после одобрения заявки.': 'The chat will be available after your application is approved.',
  'Чат клуба': 'Club chat', 'Открываем чат…': 'Opening chat…',
  'Вы останетесь участником клуба и сможете вернуться в чат со страницы клуба.': 'You will remain a club member and can rejoin the chat from the club page.',
  'Выйти из чата клуба? Вы останетесь участником клуба и сможете вернуться.': 'Leave the club chat? You will remain a club member and can rejoin later.',
  'Выйти из группы?': 'Leave this group?', 'Выходим…': 'Leaving…',
  'Участники и название этого чата управляются в клубе.': 'This chat’s members and name are managed in the club.',
  'Открыть клуб': 'Open club', 'Управление участниками': 'Manage members',

  'Групповые чаты': 'Group chats', 'Создать группу': 'Create group', 'Название группы': 'Group name',
  'Участников': 'Members', 'Групп пока нет': 'No groups yet', 'Создайте группу для общего разговора.': 'Create a group to start a shared conversation.',
  'Групповой чат': 'Group chat', 'Участники': 'Members', 'Владелец': 'Owner', 'Удалить участника': 'Remove member',
  'Передать права': 'Transfer ownership', 'Выйти из группы': 'Leave group', 'Переименовать': 'Rename',
  'Добавить': 'Add', 'Найти участника': 'Find a member', 'Название': 'Name', 'Создаём…': 'Creating…',
  'Сообщение в группе': 'Group message', 'Группа': 'Group', 'Группа недоступна': 'Group unavailable',
  'Вы больше не участник этой группы.': 'You are no longer a member of this group.',
  'Сначала передайте права владельца другому участнику.': 'Transfer ownership to another member first.',
  'Разговор с участниками группы.': 'Conversation with group members.', 'Сохранить': 'Save',
}
export function chatText(ru: string) { return getLocale() === 'en' ? en[ru] ?? ru : ru }
