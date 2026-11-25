import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../features/auth/AuthProvider";
import { clubText as c } from "../features/community/copy";
import { api, getErrorMessage } from "../shared/api";
import { useLocale } from "../shared/i18n";
import { EmptyState, ErrorState, LoadingState, PageTitle } from "../shared/ui";
import "../features/community/community.css";
type AdminUser = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  isBlocked: boolean;
  blockReason: string;
};
type ContentItem = {
  id: string;
  name?: string;
  title?: string;
  content?: string;
  description?: string;
  author?: { displayName: string };
  owner?: { displayName: string };
  seller?: { displayName: string };
};
type Content = {
  communities: ContentItem[];
  posts: ContentItem[];
  listings: ContentItem[];
};
export default function AdminPage() {
  useLocale();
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
  return <AdminPanel actorId={user.id} />;
}
function AdminPanel({ actorId }: { actorId: string }) {
  const [users, setUsers] = useState<AdminUser[]>([]),
    [content, setContent] = useState<Content | null>(null),
    [query, setQuery] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(async (search = "") => {
    setLoading(true);
    try {
      const [u, data] = await Promise.all([
        api<{ users: AdminUser[] }>(
          `/api/admin/users?q=${encodeURIComponent(search)}`,
        ),
        api<Content>("/api/admin/content"),
      ]);
      setUsers(u.users);
      setContent(data);
      setError("");
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function update(id: string, body: unknown) {
    setBusy(true);
    try {
      await api(`/api/admin/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      await load(query);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove(type: string, id: string) {
    if (
      !window.confirm(
        c(
          "Удалить объект без возможности восстановления?",
          "Permanently delete this item?",
        ),
      )
    )
      return;
    setBusy(true);
    try {
      await api(`/api/admin/content/${type}/${id}`, { method: "DELETE" });
      await load(query);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="club-stack">
      <PageTitle
        eyebrow="MotoClub"
        title={c("Администрирование", "Administration")}
        description={c(
          "Управление пользователями и содержимым приложения.",
          "Manage users and application content.",
        )}
      />
      <Link to="/moderation" className="button button-secondary">
        {c("Жалобы", "Reports")}
      </Link>
      {error && <ErrorState message={error} onRetry={() => void load(query)} />}
      <section className="panel club-section">
        <h2>{c("Пользователи", "Users")}</h2>
        <form
          className="club-actions"
          onSubmit={(e) => {
            e.preventDefault();
            void load(query);
          }}
        >
          <label>
            {c("Имя или email", "Name or email")}
            <input
              value={query}
              maxLength={100}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button className="button button-primary" disabled={loading}>
            {c("Поиск", "Search")}
          </button>
        </form>
        {loading ? (
          <LoadingState />
        ) : !users.length ? (
          <EmptyState
            title={c("Никого не найдено", "No users found")}
            description={c("Измените запрос.", "Try another search.")}
          />
        ) : (
          <ul className="club-members">
            {users.map((u) => (
              <AdminUserCard
                key={u.id}
                user={u}
                disabled={busy || u.id === actorId}
                update={update}
              />
            ))}
          </ul>
        )}
      </section>
      {content &&
        (["communities", "posts", "listings"] as const).map((type) => (
          <section className="panel club-section" key={type}>
            <h2>
              {type === "communities"
                ? c("Клубы", "Clubs")
                : type === "posts"
                  ? c("Публикации", "Posts")
                  : c("Объявления", "Listings")}
            </h2>
            {!content[type].length && <p>{c("Список пуст", "No items")}</p>}
            <ul className="club-members">
              {content[type].map((item) => (
                <li key={item.id}>
                  <div>
                    <strong className="club-preserve">
                      {item.name || item.title || item.content}
                    </strong>
                    {item.description && (
                      <p className="club-preserve">{item.description}</p>
                    )}
                    <p>
                      {item.owner?.displayName ||
                        item.author?.displayName ||
                        item.seller?.displayName}
                    </p>
                    {type !== "posts" && (
                      <Link
                        to={
                          type === "communities"
                            ? `/communities/${item.id}`
                            : `/market?q=${encodeURIComponent(item.title ?? "")}`
                        }
                      >
                        {c("Открыть", "Open")}
                      </Link>
                    )}
                  </div>
                  <button
                    className="button button-quiet"
                    disabled={busy}
                    onClick={() => void remove(type, item.id)}
                  >
                    {c("Удалить", "Delete")}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}
function AdminUserCard({
  user,
  disabled,
  update,
}: {
  user: AdminUser;
  disabled: boolean;
  update: (id: string, body: unknown) => Promise<void>;
}) {
  const [reason, setReason] = useState(user.blockReason);
  return (
    <li>
      <div className="admin-user">
        <strong>{user.displayName}</strong>
        <span>{user.email}</span>
        <span>
          {user.isBlocked
            ? c("Заблокирован", "Blocked")
            : c("Активен", "Active")}
        </span>
        <label>
          {c("Роль", "Role")}
          <select
            value={user.role}
            disabled={disabled}
            onChange={(e) => {
              const role = e.target.value;
              if (
                window.confirm(
                  c("Изменить роль пользователя?", "Change user role?"),
                )
              )
                void update(user.id, { role });
            }}
          >
            <option value="USER">{c("Пользователь", "User")}</option>
            <option value="MODERATOR">
              {c(
                "Модератор (права только внутри клуба)",
                "Moderator (club permissions only)",
              )}
            </option>
            <option value="ADMIN">{c("Администратор", "Administrator")}</option>
          </select>
        </label>
        <label>
          {c("Причина блокировки", "Block reason")}
          <input
            value={reason}
            maxLength={1000}
            disabled={disabled}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button
          className="button button-secondary"
          disabled={disabled}
          onClick={() => {
            if (
              window.confirm(
                c(
                  "Изменить блокировку пользователя?",
                  "Change user block status?",
                ),
              )
            )
              void update(user.id, {
                isBlocked: !user.isBlocked,
                blockReason: reason,
              });
          }}
        >
          {user.isBlocked
            ? c("Разблокировать", "Unblock")
            : c("Заблокировать", "Block")}
        </button>
      </div>
    </li>
  );
}
