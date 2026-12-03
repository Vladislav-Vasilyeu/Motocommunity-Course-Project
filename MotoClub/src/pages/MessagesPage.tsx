import { t, useLocale } from '../shared/i18n'

export default function MessagesPage() {
  useLocale()
  return <section className="panel mc-messaging-placeholder"><h1>{t('Сообщения')}</h1><p>{t('Откройте диалог с другим участником сообщества.')}</p></section>
}
