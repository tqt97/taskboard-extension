import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CalendarDays,
  Github,
  LayoutDashboard,
  Moon,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserRound,
} from "lucide-react";
import { TaskEditor } from "../components/TaskEditor";
import { TaskCard } from "../components/TaskCard";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { compareTasksByDate, getTaskSchedule } from "../lib/format";
import { loadData, saveBackupSnapshot, saveData } from "../lib/storage";
import { AppData, EMPTY_DATA, STATUSES } from "../lib/types";
import {
  buildSheetSyncPlan,
  validateSheetSyncResponse,
} from "../lib/sheet-sync";
import "../styles/app.css";
function Popup() {
  const [confirmTask, setConfirmTask] = useState<AppData["tasks"][number]>();
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [member, setMember] = useState("all");
  const [sortBy, setSortBy] = useState<
    "deadline" | "receivedAt" | "startAt" | "updatedAt"
  >("deadline");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [deletedTasks, setDeletedTasks] = useState<AppData["tasks"][number][]>(
    [],
  );
  const [isDarkTheme, setIsDarkTheme] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  useEffect(() => {
    loadData()
      .then((d) => {
        setData(d);
        setReady(true);
      })
      .catch(() => setLoadError("Không thể đọc dữ liệu local."));
  }, []);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark =
        data.settings.theme === "system"
          ? media.matches
          : data.settings.theme === "dark";
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      setIsDarkTheme(dark);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [data.settings.theme]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.querySelector<HTMLInputElement>(".search-box input")?.focus();
      }
      if (!event.metaKey && !event.ctrlKey && event.key.toLowerCase() === "n") {
        const target = event.target as HTMLElement;
        if (target.tagName !== "INPUT" && target.tagName !== "TEXTAREA")
          setEditor(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editor]);
  const save = (d: AppData) => {
    setSaveError("");
    void saveData(d, data)
      .then(() => loadData())
      .then((saved) => setData(saved))
      .catch(() => setSaveError("Không thể lưu thay đổi local."));
  };
  const filtered = useMemo(
    () =>
      data.tasks
        .filter(
          (t) =>
            !t.archivedAt &&
            (status === "all" || t.status === status) &&
            (member === "all" || t.memberIds.includes(member)) &&
            (!query ||
              `${t.title} ${t.description} ${t.note ?? ""}`
                .toLowerCase()
                .includes(query.toLowerCase())),
        )
        .sort((a, b) => compareTasksByDate(a, b, sortBy)),
    [data, query, status, member, sortBy],
  );
  const limit = data.settings.pageSize || 8;
  const pages = Math.max(1, Math.ceil(filtered.length / limit));
  useEffect(() => {
    setPage((current) => Math.max(1, Math.min(current, pages)));
  }, [pages]);
  const visible = filtered.slice((page - 1) * limit, page * limit);
  const upcoming = data.tasks.filter((t) => {
    const schedule = getTaskSchedule(t);
    const due = schedule.date ? new Date(schedule.date).getTime() : NaN;
    return (
      t.status !== "done" &&
      !t.archivedAt &&
      !!schedule.activeMilestone &&
      Number.isFinite(due) &&
      !schedule.overdue &&
      due - Date.now() < 7 * 86400000 &&
      due >= Date.now()
    );
  }).length;
  const persist = (task: AppData["tasks"][number]) => {
    const exists = data.tasks.some((t) => t.id === task.id);
    save({
      ...data,
      tasks: exists
        ? data.tasks.map((t) => (t.id === task.id ? task : t))
        : [task, ...data.tasks],
    });
    setEditor(false);
    setEditing(undefined);
  };
  const deleteTask = (task: AppData["tasks"][number]) => {
    setConfirmTask(task);
  };
  const confirmDeleteTask = () => {
    if (!confirmTask) return;
    const task = confirmTask;
    setConfirmTask(undefined);
    setDeletedTasks([task]);
    save({ ...data, tasks: data.tasks.filter((item) => item.id !== task.id) });
    setSaveError(`Đã xóa “${task.title}”. Bấm Hoàn tác để khôi phục.`);
  };
  const undoDelete = () => {
    if (!deletedTasks.length) return;
    const existing = new Set(data.tasks.map((item) => item.id));
    save({
      ...data,
      tasks: [
        ...deletedTasks.filter((item) => !existing.has(item.id)),
        ...data.tasks,
      ],
    });
    setDeletedTasks([]);
    setSaveError(`Đã khôi phục ${deletedTasks.length} task.`);
  };
  const deleteAllTasks = () => {
    if (!data.tasks.length) return;
    setConfirmTask(undefined);
    if (!confirm(`Xóa toàn bộ ${data.tasks.length} task khỏi workspace?`))
      return;
    setDeletedTasks(data.tasks);
    save({ ...data, tasks: [] });
    setSaveError(
      `Đã xóa toàn bộ ${data.tasks.length} task. Bấm Hoàn tác để khôi phục.`,
    );
  };
  const openSheetSync = () => {
    if (data.settings.sheetSync.endpointUrl.trim()) return;
    window.alert(
      "Chưa thiết lập Sheet endpoint. Hãy cấu hình trong trang quản lý.",
    );
    chrome.runtime.sendMessage({ type: "OPEN_DASHBOARD", tab: "sheet-sync" });
  };
  const syncSheet = async () => {
    if (!data.settings.sheetSync.endpointUrl.trim()) {
      openSheetSync();
      return;
    }
    setSyncBusy(true);
    try {
      const result = await chrome.runtime.sendMessage({
        type: "SHEET_SYNC_FETCH",
        endpointUrl: data.settings.sheetSync.endpointUrl,
        accessToken: data.settings.sheetSync.accessToken,
      });
      if (!result?.ok)
        throw new Error(result?.message ?? "Không thể đọc Sheet endpoint.");
      const plan = buildSheetSyncPlan(
        data,
        validateSheetSyncResponse(result.data),
      );
      const created = plan.changes.filter(
        (item) => item.action === "create",
      ).length;
      const updated = plan.changes.filter(
        (item) => item.action === "update",
      ).length;
      if (
        !confirm(
          `Sheet sync: tạo ${created}, cập nhật ${updated}, bỏ qua ${plan.skipped}. Apply?`,
        )
      )
        return;
      await saveBackupSnapshot(data);
      await saveData(plan.data, data);
      setData(await loadData());
      setSaveError(`Đã sync Sheet: ${created} tạo, ${updated} cập nhật.`);
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Không thể đọc Sheet endpoint.",
      );
    } finally {
      setSyncBusy(false);
    }
  };
  const toggleTheme = () =>
    save({
      ...data,
      settings: {
        ...data.settings,
        theme: isDarkTheme ? "light" : "dark",
      },
    });
  return (
    <div className="popup-shell">
      <header className="popup-header">
        <div className="brand-mark">T</div>
        <div className="brand-title">
          <b>Taskboard</b>
          <small>Việc cần làm, rõ ràng hơn</small>
        </div>
        <div className="popup-header-actions">
          <button
            className="icon-button"
            title="Sync Google Sheet"
            aria-label="Sync Google Sheet"
            disabled={syncBusy}
            onClick={() => void syncSheet()}
          >
            <RefreshCw size={17} className={syncBusy ? "spin" : ""} />
          </button>
          <button
            className="icon-button"
            title="Mở trang quản lý"
            aria-label="Mở trang quản lý"
            onClick={() =>
              chrome.runtime.sendMessage({ type: "OPEN_DASHBOARD" })
            }
          >
            <LayoutDashboard size={17} />
          </button>
          <button
            className="icon-button"
            title={
              isDarkTheme
                ? "Chuyển sang giao diện sáng"
                : "Chuyển sang giao diện tối"
            }
            aria-label={
              isDarkTheme
                ? "Chuyển sang giao diện sáng"
                : "Chuyển sang giao diện tối"
            }
            aria-pressed={isDarkTheme}
            onClick={toggleTheme}
          >
            {isDarkTheme ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>
      <section className="mini-overview">
        <div className="mini-card">
          <span>Đang mở</span>
          <div className="mini-card-value">
            <b>
              {
                data.tasks.filter((t) => t.status !== "done" && !t.archivedAt)
                  .length
              }
            </b>
            <small>task</small>
          </div>
        </div>
        <div className="mini-card amber">
          <span>Sắp đến hạn</span>
          <div className="mini-card-value">
            <b>{upcoming}</b>
            <small>7 ngày tới</small>
          </div>
        </div>
        <div className="mini-card green">
          <span>Đã xong</span>
          <div className="mini-card-value">
            <b>
              {
                data.tasks.filter((t) => t.status === "done" && !t.archivedAt)
                  .length
              }
            </b>
            <small>task</small>
          </div>
        </div>
      </section>
      <div className="popup-toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm task nhanh…"
          />
          <kbd>Ctrl/Cmd K</kbd>
        </div>
        <button
          className="button primary add-button"
          onClick={() => setEditor(true)}
        >
          <Plus size={15} />
          Tạo
        </button>
        <button
          className="icon-button popup-danger-action"
          title="Xóa toàn bộ task"
          aria-label="Xóa toàn bộ task"
          disabled={!data.tasks.length}
          onClick={deleteAllTasks}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="filter-header">
        <button
          className="filter-toggle"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal size={14} />
          {filtersOpen ? "Ẩn bộ lọc" : "Hiện bộ lọc"}
        </button>
        <span className="result-count">{filtered.length} task</span>
      </div>
      {filtersOpen && (
        <div className="filter-row">
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">Mọi trạng thái</option>
            {STATUSES.map((s) => (
              <option value={s.id} key={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            value={member}
            onChange={(e) => {
              setMember(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">Mọi member</option>
            {data.members
              .filter((item) => item.status !== "inactive")
              .map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as typeof sortBy);
              setPage(1);
            }}
          >
            <option value="deadline">Deadline gần nhất</option>
            <option value="receivedAt">Ngày nhận mới nhất</option>
            <option value="startAt">Ngày bắt đầu gần nhất</option>
            <option value="updatedAt">Cập nhật mới nhất</option>
          </select>
          <select
            value={data.settings.pageSize}
            aria-label="Số task mỗi trang"
            onChange={(e) => {
              setPage(1);
              save({
                ...data,
                settings: {
                  ...data.settings,
                  pageSize: Number(e.target.value),
                },
              });
            }}
          >
            {[3, 5, 8, 10, 20].map((size) => (
              <option value={size} key={size}>
                {size} task/trang
              </option>
            ))}
          </select>
        </div>
      )}
      {saveError && (
        <div className="notice" role="alert">
          {saveError}
          {deletedTasks.length > 0 && (
            <button onClick={undoDelete}>Hoàn tác</button>
          )}
        </div>
      )}
      <main className="popup-tasks">
        {loadError ? (
          <div className="empty-state" role="alert">
            <b>{loadError}</b>
          </div>
        ) : !ready ? (
          <p className="empty-state">Đang tải task…</p>
        ) : visible.length ? (
          visible.map((t) => (
            <TaskCard
              compact
              key={t.id}
              task={t}
              members={data.members}
              timezone={data.settings.timezone}
              onEdit={() => {
                setEditing(t.id);
                setEditor(true);
              }}
              onDelete={() => {
                deleteTask(t);
              }}
            />
          ))
        ) : (
          <div className="empty-state">
            <CalendarDays size={25} />
            <b>{query ? "Không tìm thấy task" : "Chưa có task nào"}</b>
            <span>
              {query
                ? "Thử từ khóa khác hoặc bỏ bộ lọc."
                : "Tạo task đầu tiên để bắt đầu theo dõi."}
            </span>
          </div>
        )}
      </main>
      <footer className="popup-footer">
        <div className="popup-credit">
          <b>
            <UserRound size={12} /> TuanTQ
          </b>
          <a
            className="popup-github"
            href="https://github.com/tqt97"
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub tqt97"
          >
            <Github size={12} />
            tqt97
          </a>
        </div>
        <span className="popup-page">
          {page}/{pages}
        </span>
        <div>
          <button
            aria-label="Trang trước"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            ‹
          </button>
          <button
            aria-label="Trang sau"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            ›
          </button>
        </div>
      </footer>
      {editor && (
        <TaskEditor
          task={data.tasks.find((t) => t.id === editing)}
          members={data.members}
          timezone={data.settings.timezone}
          displayName={data.settings.displayName}
          onSave={persist}
          onClose={() => {
            setEditor(false);
            setEditing(undefined);
          }}
        />
      )}
      {confirmTask && (
        <ConfirmDialog
          title="Xóa task này?"
          message={`Task “${confirmTask.title}” sẽ được xóa khỏi workspace. Bạn vẫn có thể hoàn tác ngay sau đó.`}
          confirmLabel="Xóa task"
          onConfirm={confirmDeleteTask}
          onCancel={() => setConfirmTask(undefined)}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Popup />);
