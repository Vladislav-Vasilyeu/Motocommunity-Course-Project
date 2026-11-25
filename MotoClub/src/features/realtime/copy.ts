import { getLocale } from '../../shared/i18n'
const en: Record<string, string> = {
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
