import { useState } from 'react';
import { clubText as c } from '../features/community/copy';
import { API_URL } from '../shared/api';
import { getIntlLocale, useLocale } from '../shared/i18n';
import { ErrorState, LoadingState } from '../shared/ui';
import { usePageResource } from './usePageResource';
export type AdminTargetType = 'users' | 'communities' | 'posts' | 'listings' | 'comments';
type Media = { id: string; mimeType: string; originalName: string; size: number };
type Target = { type: AdminTargetType; id: string; title: string; content: string; createdAt: string; updatedAt?: string; author?: { id: string; displayName: string }; details: Record<string, string>; media: Media[]; post?: Target; parent?: Target | null };
const fieldLabels = () => ({ email: c('Email', 'Email'), role: c('Роль', 'Role'), status: c('Статус', 'Status'), blockReason: c('Причина блокировки', 'Block reason'), city: c('Город', 'City'), ridingStyle: c('Стиль езды', 'Riding style'), profileVisibility: c('Видимость профиля', 'Profile visibility'), garageVisibility: c('Видимость гаража', 'Garage visibility'), postVisibility: c('Видимость публикаций', 'Post visibility'), rules: c('Правила', 'Rules'), visibility: c('Видимость', 'Visibility'), communityId: c('ID клуба', 'Club ID'), category: c('Категория', 'Category'), condition: c('Состояние', 'Condition'), price: c('Цена', 'Price'), deletedAt: c('Удалён', 'Deleted at') });
function fieldValue(value: string) {
  const values: Record<string, string> = { PUBLIC: c('Публично', 'Public'), FRIENDS: c('Друзья', 'Friends'), PRIVATE: c('Приватно', 'Private'), ACTIVE: c('Активен', 'Active'), BLOCKED: c('Заблокирован', 'Blocked'), CLOSED: c('Закрыто', 'Closed'), ADMIN: c('Администратор', 'Administrator'), USER: c('Пользователь', 'User'), MODERATOR: c('Модератор', 'Moderator'), new: c('Новое', 'New'), used: c('Б/у', 'Used') };
  return values[value] ?? value;
}
export default function AdminTargetPreview({ type, id, initialOpen = false }: { type: AdminTargetType; id: string; initialOpen?: boolean }) {
  useLocale();
  const [open, setOpen] = useState(initialOpen);
  const resource = usePageResource<{ target: Target }>(open ? `/api/admin/content/${type}/${encodeURIComponent(id)}` : null);
  return <details className="admin-target-preview" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{c('Просмотреть объект и контекст', 'View object and context')}</summary>
    {open && <div className="admin-preview-content" aria-busy={resource.loading}>{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={resource.error} onRetry={resource.reload} /> : resource.data && <TargetBody target={resource.data.target} />}</div>}
  </details>;
}
function TargetBody({ target }: { target: Target }) {
  const labels = fieldLabels();
  return <article className="admin-preview-body">
    {target.title && <h3>{target.title}</h3>}
    <p className="admin-preview-meta">ID: {target.id}{target.author && <> · {c('Автор', 'Author')}: {target.author.displayName} ({target.author.id})</>} · <time dateTime={target.createdAt}>{new Date(target.createdAt).toLocaleString(getIntlLocale())}</time></p>
    {target.content && <p className="admin-preview-text">{target.content}</p>}
    <dl className="admin-preview-fields">{Object.entries(target.details).filter(([, value]) => value).map(([field, value]) => <div key={field}><dt>{labels[field as keyof typeof labels] ?? field}</dt><dd>{fieldValue(value)}</dd></div>)}</dl>
    {!!target.media.length && <div className="admin-preview-media">{target.media.map(media => <PreviewMedia key={media.id} media={media} />)}</div>}
    {target.parent && <section className="admin-preview-context"><h3>{c('Родительский комментарий', 'Parent comment')}</h3><TargetBody target={target.parent} /></section>}
    {target.post && <section className="admin-preview-context"><h3>{c('Исходная публикация', 'Original post')}</h3><TargetBody target={target.post} /></section>}
  </article>;
}
function PreviewMedia({ media }: { media: Media }) {
  const [failed, setFailed] = useState(false);
  const url = `${API_URL}/api/admin/media/${encodeURIComponent(media.id)}`;
  return <figure>{failed ? <p role="status">{c('Не удалось загрузить файл', 'Could not load file')}: {media.originalName}</p> : media.mimeType.startsWith('video/') ? <video src={url} controls preload="metadata" aria-label={media.originalName} onError={() => setFailed(true)} /> : <img src={url} alt={media.originalName} loading="lazy" onError={() => setFailed(true)} />}<figcaption>{media.originalName} · {(media.size / 1024).toLocaleString(getIntlLocale(), { maximumFractionDigits: 0 })} KB</figcaption></figure>;
}
