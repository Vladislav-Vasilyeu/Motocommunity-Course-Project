import { clubText as c } from "../features/community/copy";
export default function AdminPagination({
  page,
  totalPages,
  loading,
  disabled = false,
  onChange,
}: {
  page: number;
  totalPages: number;
  loading: boolean;
  disabled?: boolean;
  onChange: (page: number) => void;
}) {
  const blocked = loading || disabled;
  return (
    <nav
      className="admin-pagination"
      aria-label={c("Страницы результатов", "Result pages")}
      aria-busy={loading}
    >
      <div className="admin-pagination-buttons">
        <button
          type="button"
          className="button button-secondary"
          disabled={blocked || page <= 1}
          onClick={() => onChange(1)}
        >
          {c("Первая", "First")}
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={blocked || page <= 1}
          onClick={() => onChange(page - 1)}
        >
          {c("Назад", "Previous")}
        </button>
      </div>
      <form
        className="admin-page-jump"
        onSubmit={(event) => {
          event.preventDefault();
          const value = Number(new FormData(event.currentTarget).get("page"));
          if (Number.isInteger(value) && value >= 1 && value <= totalPages)
            onChange(value);
        }}
      >
        <label>
          {c("Страница", "Page")}
          <input
            key={page}
            type="number"
            name="page"
            min={1}
            max={totalPages}
            defaultValue={page}
            required
            disabled={blocked}
          />
        </label>
        <span>/ {totalPages}</span>
        <button className="button button-quiet" disabled={blocked}>
          {c("Перейти", "Go")}
        </button>
      </form>
      <div className="admin-pagination-buttons">
        <button
          type="button"
          className="button button-secondary"
          disabled={blocked || page >= totalPages}
          onClick={() => onChange(page + 1)}
        >
          {c("Далее", "Next")}
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={blocked || page >= totalPages}
          onClick={() => onChange(totalPages)}
        >
          {c("Последняя", "Last")}
        </button>
      </div>
    </nav>
  );
}
