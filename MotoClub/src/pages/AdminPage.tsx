import { confirmAction } from "../shared/confirm";
import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "../features/auth/AuthProvider";
import { clubText as c } from "../features/community/copy";
import { api, getErrorMessage } from "../shared/api";
import { useLocale } from "../shared/i18n";
import { EmptyState, ErrorState, LoadingState, PageTitle } from "../shared/ui";
import AdminTargetPreview from "./AdminTargetPreview";
import AdminPagination from "./AdminPagination";
import { usePageResource } from "./usePageResource";
import "../features/admin/admin.css";
type AdminUser = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  isBlocked: boolean;
  blockReason: string;
  communityMemberships: { communityId: string; role: string; community: { name: string } }[];
};
type ContentItem = {
  id: string;
  name?: string;
  title?: string;
  content?: string;
  city?: string;
  status?: string;
  author?: { displayName: string };
  owner?: { displayName: string };
  seller?: { displayName: string };
};
type Section = "users" | "communities" | "posts" | "listings";
type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};
type Result = {
  users?: AdminUser[];
  items?: ContentItem[];
  pagination: Pagination;
};
const labels = () => ({
  users: c("Пользователи", "Users"),
  communities: c("Клубы", "Clubs"),
  posts: c("Публикации", "Posts"),
  listings: c("Объявления", "Listings"),
});
export default function AdminPage() {
  useLocale();
  const [routeParams] = useSearchParams();
  const { user, loading } = useAuth();
  if (loading) return <LoadingState />;
  if (user?.role !== "ADMIN")
    return (
      <EmptyState
        title={c("Недостаточно прав", "Access denied")}
        description={c(
          "Раздел доступен администратору.",
          "Administrator access required.",
        )}
      />
    );
  return <AdminPanel key={routeParams.toString()} actorId={user.id} />;
}
function AdminPanel({ actorId }: { actorId: string }) {
  const [urlParams, setUrlParams] = useSearchParams();
  const initialSection = urlParams.get("section");
  const [section, setSection] = useState<Section>(
    initialSection &&
      ["users", "communities", "posts", "listings"].includes(initialSection)
      ? (initialSection as Section)
      : "users",
  );
  const [query, setQuery] = useState(urlParams.get("q") ?? ""),
    [search, setSearch] = useState(urlParams.get("q") ?? ""),
    [filter, setFilter] = useState("");
  const [page, setPage] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const params = new URLSearchParams({
    q: search,
    filter,
    page: String(page),
    pageSize: "25",
  });
  const resource = usePageResource<Result>(
    `/api/admin/${section === "users" ? "users" : `content/${section}`}?${params}`,
    actorId,
  );
  const result = resource.data;
  const previousPagination = useRef<Pagination>({
    page: 1,
    pageSize: 25,
    total: 0,
    totalPages: 1,
  });
  if (result) previousPagination.current = result.pagination;
  const pagination = result?.pagination ?? previousPagination.current;
  async function mutate(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      await api(path, {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (page > 1 && (result?.users?.length ?? result?.items?.length) === 1)
        setPage(page - 1);
      else resource.reload();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  const options =
    section === "users"
      ? [
          ["ACTIVE", c("Активные", "Active")],
          ["BLOCKED", c("Заблокированные", "Blocked")],
          ["USER", c("Пользователи", "Users")],
          ["MODERATOR", c("Модераторы клубов", "Club moderators")],
          ["ADMIN", c("Администраторы", "Administrators")],
        ]
      : section === "posts"
        ? [
            ["PERSONAL", c("Личные", "Personal")],
            ["CLUB", c("Клубные", "Club")],
          ]
        : section === "listings"
          ? [
              ["ACTIVE", c("Активные", "Active")],
              ["CLOSED", c("Закрытые", "Closed")],
            ]
          : [];
  return (
    <div className="admin-workspace" aria-busy={resource.loading}>
      <PageTitle
        eyebrow="MotoClub"
        title={c("Администрирование", "Administration")}
        description={c(
          "Пользователи и содержимое приложения.",
          "Users and application content.",
        )}
      />
      <nav
        className="admin-tabs"
        aria-label={c("Разделы управления", "Management sections")}
      >
        {(Object.keys(labels()) as Section[]).map((value) => (
          <button
            key={value}
            className="category-chip"
            aria-pressed={section === value}
            onClick={async () => {
              setSection(value);
              setUrlParams({ section: value });
              setPage(1);
              setQuery("");
              setSearch("");
              setFilter("");
              setError("");
            }}
          >
            {labels()[value]}
          </button>
        ))}
        <Link className="category-chip" to="/admin/support">
          {c("Поддержка", "Support")}
        </Link>
      </nav>
      <section className="panel admin-section" aria-label={labels()[section]}>
        <form
          className="admin-filters"
          onSubmit={async (event) => {
            event.preventDefault();
            setSearch(query.trim());
            setPage(1);
          }}
        >
          <label className="admin-search">
            {c("Поиск", "Search")}
            <input
              value={query}
              maxLength={100}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                section === "users"
                  ? c("Имя или email", "Name or email")
                  : c("Текст, автор или город", "Text, author or city")
              }
            />
          </label>
          {!!options.length && (
            <label>
              {c("Фильтр", "Filter")}
              <select
                value={filter}
                onChange={async (event) => {
                  setFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">{c("Все", "All")}</option>
                {options.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="button button-primary" disabled={resource.loading}>
            {c("Найти", "Search")}
          </button>
        </form>
        {error && <ErrorState message={error} />}
        {resource.loading ? (
          <LoadingState />
        ) : resource.error ? (
          <ErrorState message={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <div className="admin-results" role="status">
              {c("Найдено", "Found")}: {result?.pagination.total ?? 0}
            </div>
            {!result?.users?.length && !result?.items?.length ? (
              <EmptyState
                title={c("Ничего не найдено", "No results")}
                description={c(
                  "Измените запрос или фильтр.",
                  "Try another search or filter.",
                )}
              />
            ) : (
              <ul className="admin-records">
                {result?.users?.map((user) => (
                  <AdminUserRow
                    key={`${user.id}:${user.role}:${user.isBlocked}:${user.blockReason}:${JSON.stringify(user.communityMemberships)}`}
                    user={user}
                    disabled={busy || user.id === actorId}
                    update={(id, body) =>
                      mutate(`/api/admin/users/${id}`, "PATCH", body)
                    }
                    previewOpen={search === user.id}
                  />
                ))}
                {result?.items?.map((item) => (
                  <li className="admin-record" key={item.id}>
                    <div className="admin-identity">
                      <strong>
                        {item.name ||
                          item.title ||
                          item.content ||
                          c("Публикация с вложениями", "Post with attachments")}
                      </strong>
                      <span>
                        {item.owner?.displayName ||
                          item.author?.displayName ||
                          item.seller?.displayName}
                        {item.city ? ` · ${item.city}` : ""}
                        {item.status ? ` · ${item.status}` : ""}
                      </span>
                    </div>
                    <div className="admin-row-actions">
                      <span className="admin-record-id">ID: {item.id}</span>
                      <button
                        className="button button-quiet"
                        disabled={busy}
                        onClick={async () => {
                          if (
                            await confirmAction(
                              c(
                                "Удалить объект без возможности восстановления?",
                                "Permanently delete this item?",
                              ),
                            )
                          )
                            void mutate(
                              `/api/admin/content/${section}/${item.id}`,
                              "DELETE",
                            );
                        }}
                      >
                        {c("Удалить", "Delete")}
                      </button>
                    </div>
                    <AdminTargetPreview
                      type={section}
                      id={item.id}
                      initialOpen={search === item.id}
                    />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <AdminPagination
          page={page}
          totalPages={pagination.totalPages}
          loading={resource.loading}
          disabled={busy}
          onChange={setPage}
        />
      </section>
    </div>
  );
}
function AdminUserRow({
  user,
  disabled,
  update,
  previewOpen,
}: {
  user: AdminUser;
  disabled: boolean;
  previewOpen: boolean;
  update: (id: string, body: unknown) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false),
    [reason, setReason] = useState(user.blockReason);
  return (
    <li className="admin-record admin-user-record">
      <div className="admin-identity">
        <strong>{user.displayName}</strong>
        <span>{user.email}</span>
        {user.blockReason && <small>{user.blockReason}</small>}
      </div>
      <label className="admin-role">
        <span>{c("Роль в приложении", "Application role")}</span>
        <select
          value={user.role}
          disabled={disabled}
          onChange={async (event) => {
            const role = event.target.value;
            if (
              await confirmAction(
                c("Изменить роль пользователя?", "Change user role?"),
              )
            )
              void update(user.id, { role });
          }}
        >
          <option value="USER">{c("Пользователь", "User")}</option>
          {user.role === 'MODERATOR' && <option value="MODERATOR" disabled>{c("Пользователь (прежняя роль)", "User (legacy role)")}</option>}
          <option value="ADMIN">{c("Администратор", "Administrator")}</option>
        </select>
      </label>
      <span className="status-pill">
        {user.isBlocked ? c("Заблокирован", "Blocked") : c("Активен", "Active")}
      </span>
      <button
        className="button button-secondary"
        disabled={disabled}
        onClick={async () => {
          if (user.isBlocked) {
            if (
              await confirmAction(
                c("Разблокировать пользователя?", "Unblock user?"),
              )
            )
              void update(user.id, {
                isBlocked: false,
                blockReason: user.blockReason,
              });
          } else setEditing(!editing);
        }}
      >
        {user.isBlocked
          ? c("Разблокировать", "Unblock")
          : c("Заблокировать", "Block")}
      </button>
      {user.role !== 'ADMIN' && <ClubModeratorControl user={user} disabled={disabled || user.isBlocked} update={update} />}
      <AdminTargetPreview type="users" id={user.id} initialOpen={previewOpen} />
      {editing && (
        <form
          className="admin-block-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              await confirmAction(
                c("Заблокировать пользователя?", "Block user?"),
              )
            )
              void update(user.id, { isBlocked: true, blockReason: reason });
          }}
        >
          <label>
            {c("Причина блокировки", "Block reason")}
            <input
              value={reason}
              maxLength={1000}
              disabled={disabled}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button className="button button-primary" disabled={disabled}>
            {c("Подтвердить", "Confirm")}
          </button>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => setEditing(false)}
          >
            {c("Отмена", "Cancel")}
          </button>
        </form>
      )}
    </li>
  );
}

function ClubModeratorControl({ user, disabled, update }: { user: AdminUser; disabled: boolean; update: (id: string, body: unknown) => Promise<void> }) {
  const memberships = user.communityMemberships.filter(member => member.role !== 'OWNER');
  const [clubId, setClubId] = useState('');
  const selected = memberships.find(member => member.communityId === clubId);
  return <details className="admin-club-roles">
    <summary>{c('Модераторы клубов', 'Club moderators')}</summary>
    {!memberships.length ? <p className="muted">{c('Нет клубов, в которых пользователь является участником. Сначала он должен вступить в клуб. Владелец уже управляет своим клубом.', 'This user has no club memberships. They must join a club first. Owners already manage their own clubs.')}</p> : <div className="admin-club-role-form">
      <label>{c('Клуб', 'Club')}<select value={clubId} disabled={disabled} onChange={event => setClubId(event.target.value)}>
        <option value="">{c('Выберите клуб', 'Select a club')}</option>
        {memberships.map(member => <option key={member.communityId} value={member.communityId}>{member.community.name}{member.role === 'MODERATOR' ? c(' — модератор', ' — moderator') : ''}</option>)}
      </select></label>
      <button type="button" className="button button-secondary" disabled={disabled || !selected} onClick={async () => {
        if (!selected) return;
        const clubRole = selected.role === 'MODERATOR' ? 'MEMBER' : 'MODERATOR';
        if (await confirmAction(clubRole === 'MODERATOR' ? c('Назначить модератором выбранного клуба?', 'Assign moderator of the selected club?') : c('Снять права модератора выбранного клуба?', 'Remove moderator rights in this club?'))) await update(user.id, { clubId, clubRole });
      }}>{selected?.role === 'MODERATOR' ? c('Снять права модератора', 'Remove moderator rights') : c('Назначить модератором', 'Assign moderator')}</button>
    </div>}
  </details>;
}
