import { useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthProvider";
import { api, getErrorMessage } from "../../shared/api";
import { useLocale } from "../../shared/i18n";
import { ErrorState, LoadingState } from "../../shared/ui";
import { usePageResource } from "../../pages/usePageResource";
import PasswordInput from "../../shared/PasswordInput";

type Preferences = {
  profileVisibility: string;
  garageVisibility: string;
  postVisibility: string;
  directPolicy: string;
  groupPolicy: string;
};
export default function AccountSettings() {
  const { user } = useAuth();
  const { t } = useLocale();
  const resource = usePageResource<{ preferences: Preferences }>(
    user && user.role !== "ADMIN" ? "/api/profile/preferences" : null,
    user?.id,
  );
  if (!user) return null;
  return (
    <section className="panel settings-panel settings-connection">
      <h2>{t(user.role === "ADMIN" ? "Безопасность аккаунта" : "Приватность и безопасность")}</h2>
      {resource.loading ? (
        <LoadingState />
      ) : resource.error ? (
        <ErrorState message={resource.error} onRetry={resource.reload} />
      ) : (
        resource.data && (
          <PreferencesForm key={user.id} initial={resource.data.preferences} />
        )
      )}
      <PasswordForm />
    </section>
  );
}
function PreferencesForm({ initial }: { initial: Preferences }) {
  const { t } = useLocale();
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const labels: Record<keyof Preferences, string> = {
    profileVisibility: "Кто видит профиль",
    garageVisibility: "Кто видит гараж",
    postVisibility: "Видимость новых публикаций",
    directPolicy: "Кто может писать лично",
    groupPolicy: "Кто может добавлять в группы",
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      await api("/api/profile/preferences", {
        method: "PATCH",
        body: JSON.stringify(value),
      });
      setSaved(true);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form-grid" onSubmit={save}>
      {(Object.keys(labels) as (keyof Preferences)[]).map((key) => (
        <label key={key}>
          {t(labels[key])}
          <select
            value={value[key]}
            onChange={(e) => {
              setSaved(false);
              setValue({ ...value, [key]: e.target.value });
            }}
            disabled={busy}
          >
            {(key.endsWith("Visibility")
              ? [
                  ["PUBLIC", "Все"],
                  ["FRIENDS", "Друзья"],
                  ["PRIVATE", "Только я"],
                ]
              : [
                  ["EVERYONE", "Все"],
                  ["FRIENDS", "Друзья"],
                  ["NOBODY", "Никто"],
                ]
            ).map(([code, label]) => (
              <option value={code} key={code}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
      ))}
      <p className="field-wide muted">
        {t(
          "Видимость новых публикаций применяется при создании. Существующие публикации меняются отдельно.",
        )}
      </p>
      <p className="field-wide muted">{t('Ограничение действует на новые обращения. Пользователи, которым вы уже написали, могут ответить.')}</p>
      {error && (
        <div className="field-wide">
          <ErrorState message={error} />
        </div>
      )}
      {saved && (
        <p role="status" className="success-message field-wide">
          {t("Сохранено")}
        </p>
      )}
      <button className="button button-primary" disabled={busy}>
        {t(busy ? "Сохраняю…" : "Сохранить")}
      </button>
    </form>
  );
}
function PasswordForm() {
  const { t } = useLocale(),
    { updateUser } = useAuth();
  const [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(
    event: FormEvent<HTMLFormElement>,
    kind: "email" | "password",
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const data = Object.fromEntries(new FormData(form));
      const result = await api<{ user?: Parameters<typeof updateUser>[0] }>(
        `/api/profile/${kind}`,
        {
          method: kind === "email" ? "PATCH" : "POST",
          body: JSON.stringify(data),
        },
      );
      if (result?.user) updateUser(result.user);
      form.reset();
      setStatus(t("Сохранено"));
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <details className="create-panel">
        <summary>{t("Изменить пароль")}</summary>
        <form
          className="form-grid"
          onSubmit={(e) => void submit(e, "password")}
        >
          <label>
            {t("Текущий пароль")}
            <PasswordInput
              name="currentPassword"
              autoComplete="current-password"
              maxLength={128}
            />
          </label>
          <label>
            {t("Новый пароль")}
            <PasswordInput
              name="password"
              autoComplete="new-password"
              strengthPolicy
              required
              minLength={10}
              maxLength={128}
            />
          </label>
          <button className="button button-primary" disabled={busy}>
            {t("Сохранить")}
          </button>
        </form>
      </details>
      <details className="create-panel">
        <summary>{t("Изменить email")}</summary>
        <form className="form-grid" onSubmit={(e) => void submit(e, "email")}>
          <label>
            Email
            <input type="email" name="email" required maxLength={254} />
          </label>
          <label>
            {t("Текущий пароль")}
            <PasswordInput
              name="password"
              required
              autoComplete="current-password"
            />
          </label>
          <button className="button button-primary" disabled={busy}>
            {t("Сохранить")}
          </button>
        </form>
      </details>
      {error && <ErrorState message={error} />}
      {status && (
        <p className="success-message" role="status">
          {status}
        </p>
      )}
    </>
  );
}
