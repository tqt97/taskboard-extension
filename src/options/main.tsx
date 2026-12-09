import React, { ChangeEvent, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  LayoutDashboard,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Users,
  Trash2,
  Pencil,
  X,
  RefreshCw,
} from "lucide-react";
import { TaskEditor } from "../components/TaskEditor";
import { TaskCard } from "../components/TaskCard";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  AppData,
  BackupSnapshot,
  EMPTY_DATA,
  MILESTONES,
  Priority,
  STATUSES,
  TASK_LEVELS,
  TASK_SIZES,
  Task,
} from "../lib/types";
import {
  loadData,
  readBackups,
  saveBackupSnapshot,
  saveData,
} from "../lib/storage";
import { parseImport, toCsv } from "../lib/transfer";
import { getTaskSchedule, uid } from "../lib/format";
import {
  buildSheetSyncPlan,
  fetchSheetSync,
  validateSheetSyncResponse,
} from "../lib/sheet-sync";
import "../styles/app.css";
type Tab =
  | "overview"
  | "guide"
  | "tasks"
  | "members"
  | "settings"
  | "sheet-sync"
  | "backup";
type ConfirmRequest = {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
};
function App() {
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [member, setMember] = useState("all");
  const [level, setLevel] = useState("all");
  const [taskSize, setTaskSize] = useState("all");
  const [view, setView] = useState<"active" | "archived">("active");
  const [quickFilter, setQuickFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [memberName, setMemberName] = useState("");
  const [displayNameDraft, setDisplayNameDraft] = useState("Bạn");
  const [editingMember, setEditingMember] = useState<string>();
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [notice, setNotice] = useState("");
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [loadError, setLoadError] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [deletedTasks, setDeletedTasks] = useState<Task[]>([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest>();
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncPreview, setSyncPreview] = useState("");
  useEffect(() => {
    Promise.all([loadData(), readBackups()])
      .then(([d, b]) => {
        setData(d);
        setDisplayNameDraft(d.settings.displayName);
        setBackups(b);
        setReady(true);
      })
      .catch(() =>
        setLoadError(
          "Không thể đọc dữ liệu local. Hãy tải lại trang hoặc khôi phục từ backup.",
        ),
      );
  }, []);
  useEffect(() => {
    const requestedTab = new URLSearchParams(window.location.search).get("tab");
    if (requestedTab === "sheet-sync" || requestedTab === "guide") {
      setTab(requestedTab);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);
  useEffect(() => {
    if (!ready) return;
    const taskId = new URLSearchParams(window.location.search).get("task");
    if (taskId && data.tasks.some((task) => task.id === taskId)) {
      setTab("tasks");
      setEditing(taskId);
      setEditor(true);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [ready, data.tasks]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        data.settings.theme === "system"
          ? media.matches
            ? "dark"
            : "light"
          : data.settings.theme;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [data.settings.theme]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      setNotice("");
      setDeletedTasks([]);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    setDisplayNameDraft(data.settings.displayName);
  }, [data.settings.displayName]);
  useEffect(() => {
    if (
      !ready ||
      !data.settings.sheetSync.autoSyncOnOptionsOpen ||
      !data.settings.sheetSync.endpointUrl
    )
      return;
    const last = data.settings.sheetSync.lastRun?.finishedAt;
    if (
      last &&
      Date.now() - Date.parse(last) <
        data.settings.sheetSync.cooldownMinutes * 60000
    )
      return;
    void runSheetSync(true);
  }, [ready]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.querySelector<HTMLInputElement>(".search-box input")?.focus();
      }
      if (!event.metaKey && !event.ctrlKey && event.key.toLowerCase() === "n") {
        const target = event.target as HTMLElement;
        if (target.tagName !== "INPUT" && target.tagName !== "TEXTAREA") {
          event.preventDefault();
          setEditing(undefined);
          setEditor(true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editor]);
  const save = (d: AppData) => {
    void saveData(d, data)
      .then(() => loadData())
      .then((saved) => setData(saved))
      .catch(() => setNotice("Không thể lưu thay đổi local."));
  };
  async function runSheetSync(auto = false) {
    if (syncBusy) return;
    const config = data.settings.sheetSync;
    if (!config.endpointUrl) {
      if (!auto) setNotice("Hãy nhập Sheet endpoint trước.");
      return;
    }
    setSyncBusy(true);
    const startedAt = new Date().toISOString();
    try {
      const response = await fetchSheetSyncThroughWorker(
        config.endpointUrl,
        config.accessToken,
      );
      const plan = buildSheetSyncPlan(data, response);
      const created = plan.changes.filter(
        (item) => item.action === "create",
      ).length;
      const updated = plan.changes.filter(
        (item) => item.action === "update",
      ).length;
      const unchanged = plan.changes.filter(
        (item) => item.action === "unchanged",
      ).length;
      const summary = {
        startedAt,
        finishedAt: new Date().toISOString(),
        status: (plan.warnings.length || plan.skipped || plan.conflicts
          ? "partial"
          : "success") as "partial" | "success",
        created,
        updated,
        unchanged,
        skipped: plan.skipped,
        warnings: plan.warnings.length,
        errors: plan.conflicts,
        sourceGeneratedAt: response.generatedAt,
      };
      if (
        !auto &&
        !confirm(
          `Sheet sync sẽ tạo ${created}, cập nhật ${updated}, bỏ qua ${plan.skipped}. Apply?`,
        )
      ) {
        setSyncPreview(
          `Preview: ${created} created · ${updated} updated · ${unchanged} unchanged · ${plan.warnings.length} warning`,
        );
        return;
      }
      await saveBackupSnapshot(data);
      const next = {
        ...plan.data,
        settings: {
          ...plan.data.settings,
          sheetSync: { ...config, lastRun: summary },
        },
      };
      await saveData(next, data);
      setData(await loadData());
      setSyncPreview(
        `Đã đồng bộ: ${created} tạo · ${updated} cập nhật · ${unchanged} không đổi · ${plan.warnings.length} cảnh báo`,
      );
      if (plan.warnings.length)
        setNotice(
          plan.warnings
            .slice(0, 3)
            .map((item) => item.message)
            .join(" "),
        );
    } catch (error) {
      const summary = {
        startedAt,
        finishedAt: new Date().toISOString(),
        status: "failed" as const,
        created: 0,
        updated: 0,
        unchanged: 0,
        skipped: 0,
        warnings: 0,
        errors: 1,
        message:
          error instanceof Error ? error.message : "Không thể đồng bộ Sheet.",
      };
      const next = {
        ...data,
        settings: {
          ...data.settings,
          sheetSync: { ...data.settings.sheetSync, lastRun: summary },
        },
      };
      await saveData(next, data).catch(() => undefined);
      setNotice(summary.message ?? "Không thể đồng bộ Sheet.");
    } finally {
      setSyncBusy(false);
    }
  }
  async function fetchSheetSyncThroughWorker(
    endpointUrl: string,
    accessToken?: string,
  ) {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage)
      return fetchSheetSync(endpointUrl, accessToken);
    const result = await chrome.runtime.sendMessage({
      type: "SHEET_SYNC_FETCH",
      endpointUrl,
      accessToken,
    });
    if (!result?.ok)
      throw new Error(result?.message ?? "Không thể đọc Sheet endpoint.");
    return validateSheetSyncResponse(result.data);
  }
  const filtered = useMemo(
    () =>
      data.tasks
        .filter(
          (t) =>
            (status === "all" || t.status === status) &&
            (status !== "all" || t.status !== "done") &&
            (priority === "all" || t.priority === priority) &&
            (level === "all" || t.level === level) &&
            (taskSize === "all" || t.taskSize === taskSize) &&
            (member === "all" || t.memberIds.includes(member)) &&
            (view === "archived" ? !!t.archivedAt : !t.archivedAt) &&
            (quickFilter === "all" ||
              (quickFilter === "overdue" && getTaskSchedule(t).overdue) ||
              (quickFilter === "waiting" &&
                (t.status === "review" ||
                  t.status === "devup_review" ||
                  t.status === "staging_review" ||
                  /confirm|chờ|waiting/i.test(t.note ?? ""))) ||
              (quickFilter === "checklist" && t.checklist.length > 0)) &&
            (!query ||
              `${t.title} ${t.description} ${t.note ?? ""}`
                .toLowerCase()
                .includes(query.toLowerCase())),
        )
        .sort((a, b) => {
          const aDate = getTaskSchedule(a).date
            ? new Date(getTaskSchedule(a).date!).getTime()
            : Infinity;
          const bDate = getTaskSchedule(b).date
            ? new Date(getTaskSchedule(b).date!).getTime()
            : Infinity;
          return aDate - bDate;
        }),
    [data, query, status, priority, level, taskSize, member, view, quickFilter],
  );
  const pageSize = data.settings.pageSize || 10;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => {
    setPage((current) => Math.max(1, Math.min(current, pages)));
  }, [pages]);
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const allVisibleSelected =
    visible.length > 0 &&
    visible.every((task) => selectedTaskIds.includes(task.id));
  const open = data.tasks.filter((t) => t.status !== "done" && !t.archivedAt);
  const dueSoon = open.filter((t) => {
    const schedule = getTaskSchedule(t);
    const due = schedule.date ? new Date(schedule.date).getTime() : NaN;
    return (
      !!schedule.activeMilestone &&
      Number.isFinite(due) &&
      !schedule.overdue &&
      due - Date.now() < 7 * 86400000 &&
      due >= Date.now()
    );
  });
  const overdue = open.filter((t) => getTaskSchedule(t).overdue);
  const persist = (task: Task) => {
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
  const deleteTask = (task: Task) => {
    setConfirmRequest({
      title: "Xóa task này?",
      message: `Task “${task.title}” sẽ được xóa khỏi workspace. Bạn vẫn có thể hoàn tác ngay sau đó.`,
      confirmLabel: "Xóa task",
      onConfirm: () => {
        setConfirmRequest(undefined);
        setDeletedTasks([task]);
        setSelectedTaskIds((ids) => ids.filter((id) => id !== task.id));
        save({
          ...data,
          tasks: data.tasks.filter((item) => item.id !== task.id),
        });
        setNotice(`Đã xóa “${task.title}”.`);
      },
    });
  };
  const deleteSelectedTasks = () => {
    const tasks = data.tasks.filter((task) =>
      selectedTaskIds.includes(task.id),
    );
    if (!tasks.length) return;
    setConfirmRequest({
      title: `Xóa ${tasks.length} task?`,
      message:
        "Các task đã chọn sẽ bị xóa khỏi workspace. Bạn vẫn có thể hoàn tác ngay sau đó.",
      confirmLabel: `Xóa ${tasks.length} task`,
      onConfirm: () => {
        setConfirmRequest(undefined);
        setDeletedTasks(tasks);
        setSelectedTaskIds([]);
        save({
          ...data,
          tasks: data.tasks.filter(
            (task) => !selectedTaskIds.includes(task.id),
          ),
        });
        setNotice(`Đã xóa ${tasks.length} task.`);
      },
    });
  };
  const deleteAllTasks = () => {
    if (!data.tasks.length) return;
    setConfirmRequest({
      title: `Xóa toàn bộ ${data.tasks.length} task?`,
      message:
        "Toàn bộ task, bao gồm task đã hoàn thành và archived, sẽ bị xóa khỏi workspace. Bạn vẫn có thể hoàn tác ngay sau đó.",
      confirmLabel: "Xóa toàn bộ",
      onConfirm: () => {
        setConfirmRequest(undefined);
        setDeletedTasks(data.tasks);
        setSelectedTaskIds([]);
        save({ ...data, tasks: [] });
        setNotice(`Đã xóa toàn bộ ${data.tasks.length} task.`);
      },
    });
  };
  const deleteMember = (memberId: string, memberName: string) => {
    const count = data.tasks.filter((task) =>
      task.memberIds.includes(memberId),
    ).length;
    setConfirmRequest({
      title: "Xóa thành viên này?",
      message: `${memberName} sẽ bị gỡ khỏi ${count} task nhưng các task vẫn được giữ lại.`,
      confirmLabel: "Xóa thành viên",
      onConfirm: () => {
        setConfirmRequest(undefined);
        save({
          ...data,
          members: data.members.filter((member) => member.id !== memberId),
          tasks: data.tasks.map((task) => ({
            ...task,
            memberIds: task.memberIds.filter((id) => id !== memberId),
          })),
        });
        if (editingMember === memberId) cancelMemberEdit();
      },
    });
  };
  const archiveTask = (task: Task) =>
    save({
      ...data,
      tasks: data.tasks.map((item) =>
        item.id === task.id
          ? {
              ...item,
              archivedAt: item.archivedAt
                ? undefined
                : new Date().toISOString(),
            }
          : item,
      ),
    });
  const snoozeTask = (task: Task) => {
    save({
      ...data,
      tasks: data.tasks.map((item) =>
        item.id === task.id
          ? {
              ...item,
              snoozedUntil: new Date(Date.now() + 3600000).toISOString(),
            }
          : item,
      ),
    });
    setNotice("Đã tạm hoãn nhắc task trong 1 giờ.");
  };
  const toggleChecklist = (task: Task, itemId: string) =>
    save({
      ...data,
      tasks: data.tasks.map((item) =>
        item.id === task.id
          ? {
              ...item,
              checklist: item.checklist.map((check) =>
                check.id === itemId ? { ...check, done: !check.done } : check,
              ),
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    });
  const undoDelete = () => {
    if (!deletedTasks.length) return;
    const existing = new Set(data.tasks.map((task) => task.id));
    save({
      ...data,
      tasks: [
        ...deletedTasks.filter((task) => !existing.has(task.id)),
        ...data.tasks,
      ],
    });
    setDeletedTasks([]);
    setNotice(`Đã khôi phục ${deletedTasks.length} task.`);
  };
  const exportJson = () =>
    download(
      "taskboard-backup.json",
      JSON.stringify(data, null, 2),
      "application/json",
    );
  const exportCsv = () =>
    download("taskboard-tasks.csv", toCsv(data), "text/csv;charset=utf-8");
  function download(name: string, content: string, type: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const report = parseImport(await file.text(), data, importMode);
      if (report.skipped && report.importedTasks === 0)
        throw new Error(report.warnings.join("\n"));
      if (
        !confirm(
          `Import ${report.importedTasks} task và ${report.importedMembers} thành viên? Bỏ qua ${report.skipped} dòng lỗi. Tiếp tục?`,
        )
      )
        return;
      save(report.data);
      setNotice(
        `Đã nhập ${report.importedTasks} task, ${report.importedMembers} thành viên. ${report.skipped} dòng bị bỏ qua.`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Không thể đọc file.");
    } finally {
      e.target.value = "";
    }
  }
  function saveMember() {
    const name = memberName.trim();
    if (!name) {
      setNotice("Vui lòng nhập tên thành viên.");
      return;
    }
    if (
      data.members.some(
        (m) =>
          m.id !== editingMember && m.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      setNotice("Tên thành viên đã tồn tại.");
      return;
    }
    if (editingMember) {
      save({
        ...data,
        members: data.members.map((m) =>
          m.id === editingMember ? { ...m, name } : m,
        ),
      });
      setNotice("Đã cập nhật thành viên.");
    } else {
      save({
        ...data,
        members: [
          ...data.members,
          {
            id: uid(),
            name,
            color: ["#6778e8", "#29a785", "#e58c48", "#cf5d76", "#8c68c7"][
              data.members.length % 5
            ],
            status: "active",
            createdAt: new Date().toISOString(),
          },
        ],
      });
      setNotice("Đã thêm thành viên.");
    }
    setMemberName("");
    setEditingMember(undefined);
  }
  function editMember(memberId: string) {
    const target = data.members.find((m) => m.id === memberId);
    if (!target) return;
    setEditingMember(memberId);
    setMemberName(target.name);
    setTab("members");
  }
  function cancelMemberEdit() {
    setEditingMember(undefined);
    setMemberName("");
  }
  function restoreBackup(snapshot: AppData) {
    if (confirm("Khôi phục sẽ thay toàn bộ dữ liệu hiện tại. Bạn chắc chắn?")) {
      save(snapshot);
      setNotice("Đã khôi phục backup.");
    }
  }
  const nav: [Tab, string, React.ReactNode][] = [
    ["overview", "Tổng quan", <LayoutDashboard size={17} />],
    ["guide", "Guide", <BookOpen size={17} />],
    ["tasks", "Danh sách task", <Activity size={17} />],
    ["members", "Thành viên", <Users size={17} />],
    ["sheet-sync", "Đồng bộ Sheet", <RefreshCw size={17} />],
    ["settings", "Cài đặt", <Settings2 size={17} />],
    ["backup", "Sao lưu & dữ liệu", <ArrowDownToLine size={17} />],
  ];
  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark">T</div>
          <div>
            <b>Taskboard</b>
            <small>LOCAL WORKSPACE</small>
          </div>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          {nav.map(([id, label, icon]) => (
            <button
              key={id}
              className={`nav-item ${tab === id ? "active" : ""}`}
              onClick={() => {
                setNotice("");
                setTab(id);
              }}
            >
              {icon}
              <span>{label}</span>
              {id === "tasks" && <small>{data.tasks.length}</small>}
              {id === "members" && (
                <small>
                  {
                    data.members.filter(
                      (member) => member.status !== "inactive",
                    ).length
                  }
                </small>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-badge">
            <span />
            Dữ liệu lưu trên thiết bị
          </div>
          <a href="https://github.com/tqt97" target="_blank" rel="noreferrer">
            TuanTQ · GitHub ↗
          </a>
        </div>
      </aside>
      <main className="main-area">
        <header className="page-top">
          <div>
            <p className="eyebrow">TASKBOARD / {tab.toUpperCase()}</p>
            <h1>{nav.find((n) => n[0] === tab)?.[1]}</h1>
          </div>
          <div className="top-actions">
            <span className="date-chip">
              <CalendarDays size={15} />
              {new Intl.DateTimeFormat("vi-VN", {
                timeZone: data.settings.timezone,
                dateStyle: "full",
              }).format(new Date())}
            </span>
            <button
              className="button primary"
              onClick={() => {
                setEditing(undefined);
                setEditor(true);
              }}
            >
              <Plus size={16} />
              Tạo task
            </button>
          </div>
        </header>
        {notice && (
          <div className="notice">
            <Check size={15} />
            {notice}
            {deletedTasks.length > 0 && (
              <button onClick={undoDelete}>Hoàn tác</button>
            )}
            <button onClick={() => setNotice("")}>Đóng</button>
          </div>
        )}
        {loadError ? (
          <div className="empty-state" role="alert">
            <b>{loadError}</b>
          </div>
        ) : !ready ? (
          <div className="loading">Đang nạp dữ liệu local…</div>
        ) : (
          <>
            {tab === "guide" && (
              <div className="guide-stack">
                <section className="panel guide-intro">
                  <div>
                    <span className="overview-hero-label">START HERE</span>
                    <h2>Hướng dẫn sử dụng Taskboard</h2>
                    <p>
                      Taskboard là workspace local-first: quản lý task, mốc
                      thời gian, thành viên, nhắc việc và sao lưu ngay trên
                      profile trình duyệt hiện tại.
                    </p>
                  </div>
                  <div className="guide-intro-badge">
                    <BookOpen size={24} />
                    <b>Đọc theo thứ tự</b>
                    <small>Cài đặt → Task → Dữ liệu</small>
                  </div>
                </section>
                <div className="guide-grid">
                  <section className="panel guide-card">
                    <span className="guide-index">01</span>
                    <h3>Cài đặt và mở app</h3>
                    <p>
                      Build bằng <code>npm run build</code>, mở
                      <code> chrome://extensions</code>, bật Developer mode,
                      chọn Load unpacked và nạp thư mục <code>dist</code>.
                    </p>
                    <p>
                      Ghim icon Taskboard để mở popup. Bấm biểu tượng dashboard
                      để vào trang quản lý đầy đủ.
                    </p>
                  </section>
                  <section className="panel guide-card">
                    <span className="guide-index">02</span>
                    <h3>Tạo và theo dõi task</h3>
                    <p>
                      Tạo task với title, status, priority, member, ngày nhận,
                      deadline tùy chọn, checklist, mô tả và link PR/Spec/
                      Design/Bug.
                    </p>
                    <p>
                      Workflow: Todo → In progress → Review → Dev up → Devup
                      review → Fix SR → Staging up → Release → Done.
                    </p>
                  </section>
                  <section className="panel guide-card">
                    <span className="guide-index">03</span>
                    <h3>Thành viên và bộ lọc</h3>
                    <p>
                      Thêm member trong tab Thành viên. Member inactive không
                      được chọn cho task mới nhưng assignment cũ vẫn được giữ.
                    </p>
                    <p>
                      Danh sách task hỗ trợ tìm kiếm, status, priority, member,
                      độ khó, task size, archived, quá hạn và checklist.
                    </p>
                  </section>
                  <section className="panel guide-card">
                    <span className="guide-index">04</span>
                    <h3>Nhắc việc và mốc thời gian</h3>
                    <p>
                      Cấu hình nhắc trước Deadline, Devup, Staging up và
                      Release. Chọn timezone; mặc định là
                      <code> Asia/Ho_Chi_Minh</code>.
                    </p>
                    <p>
                      Chỉ task active, chưa Done và chưa archive mới được lập
                      lịch nhắc. Có thể snooze một task trong 1 giờ.
                    </p>
                  </section>
                  <section className="panel guide-card">
                    <span className="guide-index">05</span>
                    <h3>Import, export và backup</h3>
                    <p>
                      Export JSON để sao lưu đầy đủ task, member, settings.
                      Export CSV để làm việc với Excel hoặc Google Sheets.
                    </p>
                    <p>
                      Import Gộp giữ dữ liệu hiện tại; Import Thay thế thay
                      toàn bộ. Backup tự động giữ tối đa 10 bản local.
                    </p>
                  </section>
                  <section className="panel guide-card">
                    <span className="guide-index">06</span>
                    <h3>Đồng bộ Google Sheet</h3>
                    <p>
                      Cấu hình endpoint JSON và access token trong tab Đồng bộ
                      Sheet. Luồng sync là một chiều: Sheet → Taskboard.
                    </p>
                    <p>
                      Extension tạo backup trước khi apply; preview sẽ báo số
                      task tạo mới, cập nhật, bỏ qua và cảnh báo.
                    </p>
                  </section>
                </div>
                <section className="panel guide-footer-note">
                  <b>Nguyên tắc an toàn dữ liệu</b>
                  <span>
                    Dữ liệu nằm trong chrome.storage.local của profile hiện
                    tại, không có server/analytics. Trước khi đổi máy hoặc gỡ
                    extension, hãy Export JSON ra nơi lưu trữ riêng.
                  </span>
                </section>
              </div>
            )}
            {tab === "overview" && (
              <>
                <section className="overview-hero">
                  <div className="overview-hero-copy">
                    <span className="overview-hero-label">
                      WORKSPACE SNAPSHOT
                    </span>
                    <h2>
                      Chào bạn <span>✦</span>
                    </h2>
                    <p>
                      Theo dõi tiến độ, mốc sắp tới và những task cần xử lý.
                    </p>
                    <button
                      className="button secondary overview-hero-action"
                      onClick={() => {
                        setTab("tasks");
                        setStatus("all");
                      }}
                    >
                      Xem danh sách task <ArrowDownToLine size={14} />
                    </button>
                  </div>
                  <div className="overview-hero-metrics">
                    <div>
                      <small>Tổng task</small>
                      <b>{data.tasks.length}</b>
                    </div>
                    <div>
                      <small>Đang mở</small>
                      <b>{open.length}</b>
                    </div>
                    <div>
                      <small>Sắp hạn</small>
                      <b>{dueSoon.length}</b>
                    </div>
                    <div>
                      <small>Thành viên active</small>
                      <b>
                        {
                          data.members.filter(
                            (member) => member.status !== "inactive",
                          ).length
                        }
                      </b>
                    </div>
                  </div>
                </section>
                <section className="stats-grid">
                  {STATUSES.map((s) => (
                    <button
                      className={`stat-card ${s.id}`}
                      key={s.id}
                      onClick={() => {
                        setStatus(s.id);
                        setTab("tasks");
                      }}
                    >
                      <div className="stat-icon">
                        {s.id === "done" ? (
                          <Check size={18} />
                        ) : s.id === "review" ? (
                          <Activity size={18} />
                        ) : (
                          <Clock3 size={18} />
                        )}
                      </div>
                      <span>{s.label}</span>
                      <b>
                        {data.tasks.filter((t) => t.status === s.id).length}
                      </b>
                      <small>task</small>
                    </button>
                  ))}
                </section>
                <div className="overview-grid">
                  <section className="panel">
                    <div className="section-head">
                      <div>
                        <h3>Sắp đến hạn</h3>
                        <p>Deadline trong 7 ngày tới</p>
                      </div>
                      <button
                        className="text-button"
                        onClick={() => {
                          setTab("tasks");
                          setStatus("all");
                        }}
                      >
                        Xem tất cả <ArrowDownToLine size={14} />
                      </button>
                    </div>
                    {dueSoon.length ? (
                      dueSoon.slice(0, 5).map((t) => (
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
                          onArchive={() => archiveTask(t)}
                          onSnooze={() => snoozeTask(t)}
                          onToggleChecklist={(itemId) =>
                            toggleChecklist(t, itemId)
                          }
                        />
                      ))
                    ) : (
                      <div className="empty-inline">
                        <Check size={17} />
                        Không có deadline gấp trong tuần này.
                      </div>
                    )}
                  </section>
                  <section className="panel attention-panel">
                    <div className="section-head">
                      <div>
                        <h3>Cần chú ý</h3>
                        <p>Việc cần xử lý</p>
                      </div>
                    </div>
                    <div className="attention-item">
                      <div className="attention-icon danger">
                        <Clock3 size={17} />
                      </div>
                      <span>
                        <b>{overdue.length} task</b>
                        <small>đã quá deadline</small>
                      </span>
                    </div>
                    <div className="attention-item">
                      <div className="attention-icon amber">
                        <CalendarDays size={17} />
                      </div>
                      <span>
                        <b>{dueSoon.length} task</b>
                        <small>đến hạn trong 7 ngày</small>
                      </span>
                    </div>
                    <div className="attention-item">
                      <div className="attention-icon blue">
                        <Users size={17} />
                      </div>
                      <span>
                        <b>
                          {
                            data.members.filter(
                              (member) => member.status !== "inactive",
                            ).length
                          }{" "}
                          thành viên
                        </b>
                        <small>đang hoạt động</small>
                      </span>
                    </div>
                  </section>
                </div>
              </>
            )}
            {tab === "tasks" && (
              <section className="panel task-list-panel">
                <div className="task-list-toolbar">
                  <div className="search-box wide">
                    <Search size={16} />
                    <input
                      placeholder="Tìm theo tên hoặc nội dung task…"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setPage(1);
                      }}
                    />
                  </div>
                  <button
                    className="filter-button"
                    aria-expanded={filtersOpen}
                    onClick={() => setFiltersOpen((open) => !open)}
                  >
                    <SlidersHorizontal size={15} />
                    {filtersOpen ? "Ẩn bộ lọc" : "Hiện bộ lọc"}
                  </button>
                  <button
                    className="button danger-ghost task-toolbar-delete-all"
                    type="button"
                    disabled={!data.tasks.length}
                    onClick={deleteAllTasks}
                  >
                    <Trash2 size={15} />
                    Xóa all
                  </button>
                </div>
                {filtersOpen && (
                  <div className="filter-controls">
                    <select
                      value={status}
                      onChange={(e) => {
                        setStatus(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="all">Mọi trạng thái</option>
                      {STATUSES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={priority}
                      onChange={(e) => {
                        setPriority(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="all">Mọi ưu tiên</option>
                      {(["urgent", "high", "medium", "low"] as Priority[]).map(
                        (p) => (
                          <option key={p} value={p}>
                            {
                              (
                                {
                                  urgent: "Khẩn cấp",
                                  high: "Cao",
                                  medium: "Trung bình",
                                  low: "Thấp",
                                } as Record<string, string>
                              )[p]
                            }
                          </option>
                        ),
                      )}
                    </select>
                    <select
                      value={member}
                      onChange={(e) => {
                        setMember(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="all">Mọi thành viên</option>
                      {data.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={level}
                      onChange={(e) => {
                        setLevel(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="all">Mọi độ khó</option>
                      {TASK_LEVELS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={taskSize}
                      onChange={(e) => {
                        setTaskSize(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="all">Mọi loại task</option>
                      {TASK_SIZES.map((size) => (
                        <option key={size.id} value={size.id}>
                          {size.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={view}
                      onChange={(e) => {
                        setView(e.target.value as "active" | "archived");
                        setPage(1);
                      }}
                    >
                      <option value="active">Task đang dùng</option>
                      <option value="archived">Task đã lưu trữ</option>
                    </select>
                    <select
                      value={quickFilter}
                      onChange={(e) => {
                        setQuickFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="all">Bộ lọc nhanh</option>
                      <option value="overdue">Quá hạn</option>
                      <option value="waiting">Đang chờ confirm</option>
                      <option value="checklist">Có checklist</option>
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
                      {[3, 5, 8, 10, 20, 50].map((size) => (
                        <option value={size} key={size}>
                          {size} task/trang
                        </option>
                      ))}
                    </select>
                    <span className="result-count">{filtered.length} task</span>
                  </div>
                )}
                {visible.length > 0 && (
                  <div
                    className="bulk-actions"
                    role="toolbar"
                    aria-label="Thao tác nhiều task"
                  >
                    <label className="bulk-select-all">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={(event) => {
                          const ids = visible.map((task) => task.id);
                          setSelectedTaskIds((current) =>
                            event.target.checked
                              ? [...new Set([...current, ...ids])]
                              : current.filter((id) => !ids.includes(id)),
                          );
                        }}
                      />
                      <span>Chọn trang này</span>
                    </label>
                    <span className="bulk-count">
                      {selectedTaskIds.length
                        ? `Đã chọn ${selectedTaskIds.length} task`
                        : "Chưa chọn task"}
                    </span>
                    <button
                      className="button danger-ghost bulk-delete-button"
                      type="button"
                      disabled={!selectedTaskIds.length}
                      onClick={deleteSelectedTasks}
                    >
                      <Trash2 size={15} />
                      Xóa đã chọn
                    </button>
                  </div>
                )}
                {visible.length ? (
                  visible.map((t) => (
                    <div className="selectable-task" key={t.id}>
                      <label className="task-select-checkbox">
                        <input
                          type="checkbox"
                          checked={selectedTaskIds.includes(t.id)}
                          aria-label={`Chọn task ${t.title}`}
                          onChange={(event) =>
                            setSelectedTaskIds((current) =>
                              event.target.checked
                                ? [...current, t.id]
                                : current.filter((id) => id !== t.id),
                            )
                          }
                        />
                      </label>
                      <TaskCard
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
                        onArchive={() => archiveTask(t)}
                        onSnooze={() => snoozeTask(t)}
                        onToggleChecklist={(itemId) =>
                          toggleChecklist(t, itemId)
                        }
                      />
                    </div>
                  ))
                ) : (
                  <div className="empty-state">
                    <Search size={24} />
                    <b>Không có task phù hợp</b>
                    <span>Thử đổi bộ lọc hoặc tạo task mới.</span>
                  </div>
                )}
                <div className="pagination">
                  <span>
                    Hiển thị {visible.length} / {filtered.length} task
                  </span>
                  <div>
                    <button
                      className="icon-button"
                      disabled={page <= 1}
                      onClick={() => setPage(page - 1)}
                    >
                      <ChevronLeft size={17} />
                    </button>
                    <b>
                      {page} / {pages}
                    </b>
                    <button
                      className="icon-button"
                      disabled={page >= pages}
                      onClick={() => setPage(page + 1)}
                    >
                      <ChevronRight size={17} />
                    </button>
                  </div>
                </div>
              </section>
            )}
            {tab === "members" && (
              <section className="panel members-panel">
                <div className="section-head">
                  <div>
                    <h3>Quản lý thành viên</h3>
                    <p>Thành viên được gán vào một hoặc nhiều task.</p>
                  </div>
                </div>
                <form
                  className="add-member-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveMember();
                  }}
                >
                  <input
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    maxLength={80}
                    required
                    placeholder={
                      editingMember ? "Tên thành viên" : "Tên thành viên mới"
                    }
                  />
                  <button className="button primary">
                    {editingMember ? <Pencil size={15} /> : <Plus size={15} />}{" "}
                    {editingMember ? "Lưu thành viên" : "Thêm thành viên"}
                  </button>
                </form>
                {editingMember && (
                  <button
                    className="text-button cancel-member-edit"
                    type="button"
                    onClick={cancelMemberEdit}
                  >
                    <X size={14} />
                    Hủy chỉnh sửa
                  </button>
                )}
                <div className="member-list">
                  {data.members.length ? (
                    data.members.map((m) => (
                      <div className="member-row" key={m.id}>
                        <span
                          className="avatar large"
                          style={{ background: m.color }}
                        >
                          {m.name.slice(0, 1).toUpperCase()}
                        </span>
                        <div>
                          <b>{m.name}</b>
                          <small>
                            {
                              data.tasks.filter(
                                (t) =>
                                  t.memberIds.includes(m.id) &&
                                  t.status !== "done",
                              ).length
                            }{" "}
                            task đang mở
                          </small>
                        </div>
                        <select
                          className="member-status-select"
                          value={m.status}
                          aria-label={`Trạng thái ${m.name}`}
                          onChange={(e) =>
                            save({
                              ...data,
                              members: data.members.map((member) =>
                                member.id === m.id
                                  ? {
                                      ...member,
                                      status: e.target.value as
                                        "active" | "inactive",
                                    }
                                  : member,
                              ),
                            })
                          }
                        >
                          <option value="active">Đang hoạt động</option>
                          <option value="inactive">Ngừng hoạt động</option>
                        </select>
                        <button
                          className="button secondary member-edit"
                          type="button"
                          onClick={() => editMember(m.id)}
                        >
                          <Pencil size={15} />
                          Sửa
                        </button>
                        <button
                          className="button danger-ghost"
                          type="button"
                          onClick={() => deleteMember(m.id, m.name)}
                        >
                          <Trash2 size={15} />
                          Xóa
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="empty-state">
                      <Users size={24} />
                      <b>Chưa có thành viên</b>
                      <span>Thêm thành viên để phân công task.</span>
                    </div>
                  )}
                </div>
              </section>
            )}
            {tab === "settings" && (
              <div className="settings-stack">
                <section className="panel settings-panel">
                  <div className="section-head">
                    <div>
                      <h3>Nhắc việc</h3>
                      <p>Quy tắc áp dụng chung cho mọi task chưa hoàn thành.</p>
                    </div>
                  </div>
                  <div className="reminder-list">
                    {MILESTONES.map((m) => {
                      const rule = data.settings.reminders[m.id];
                      return (
                        <div className="reminder-row" key={m.id}>
                          <div className="reminder-label">
                            <div className="reminder-icon">
                              <Clock3 size={16} />
                            </div>
                            <div>
                              <b>{m.label}</b>
                              <small>Nhắc trước mốc thời gian</small>
                            </div>
                          </div>
                          <label className="switch">
                            <input
                              type="checkbox"
                              checked={rule.enabled}
                              onChange={(e) =>
                                save({
                                  ...data,
                                  settings: {
                                    ...data.settings,
                                    reminders: {
                                      ...data.settings.reminders,
                                      [m.id]: {
                                        ...rule,
                                        enabled: e.target.checked,
                                      },
                                    },
                                  },
                                })
                              }
                            />
                            <span />
                          </label>
                          <input
                            className="number-input"
                            type="number"
                            min="0"
                            max="365"
                            value={rule.amount}
                            onChange={(e) =>
                              save({
                                ...data,
                                settings: {
                                  ...data.settings,
                                  reminders: {
                                    ...data.settings.reminders,
                                    [m.id]: {
                                      ...rule,
                                      amount: Number(e.target.value),
                                    },
                                  },
                                },
                              })
                            }
                          />
                          <select
                            value={rule.unit}
                            onChange={(e) =>
                              save({
                                ...data,
                                settings: {
                                  ...data.settings,
                                  reminders: {
                                    ...data.settings.reminders,
                                    [m.id]: {
                                      ...rule,
                                      unit: e.target.value as "hours" | "days",
                                    },
                                  },
                                },
                              })
                            }
                          >
                            <option value="hours">Giờ</option>
                            <option value="days">Ngày</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </section>
                <section className="panel settings-panel">
                  <div className="section-head">
                    <div>
                      <h3>Hiển thị & múi giờ</h3>
                      <p>Điều chỉnh cách hiển thị trong extension.</p>
                    </div>
                  </div>
                  <div className="setting-control">
                    <label>
                      <b>Tên hiển thị</b>
                      <small>Tên dùng cho lời chào và footer popup.</small>
                    </label>
                    <input
                      className="display-name-input"
                      value={displayNameDraft}
                      maxLength={60}
                      onChange={(e) => setDisplayNameDraft(e.target.value)}
                      onBlur={() => {
                        const nextName = displayNameDraft.trim() || "Bạn";
                        setDisplayNameDraft(nextName);
                        if (nextName !== data.settings.displayName)
                          save({
                            ...data,
                            settings: {
                              ...data.settings,
                              displayName: nextName,
                            },
                          });
                      }}
                    />
                  </div>
                  <div className="setting-control">
                    <label>
                      <b>Múi giờ</b>
                      <small>Dùng cho ngày giờ, nhắc việc và backup.</small>
                    </label>
                    <select
                      value={data.settings.timezone}
                      onChange={(e) =>
                        save({
                          ...data,
                          settings: {
                            ...data.settings,
                            timezone: e.target.value,
                          },
                        })
                      }
                    >
                      <option value="Asia/Ho_Chi_Minh">
                        Asia/Ho_Chi_Minh (UTC+7)
                      </option>
                      <option value="Asia/Tokyo">Asia/Tokyo</option>
                      <option value="UTC">UTC</option>
                      <option value="America/Los_Angeles">
                        America/Los_Angeles
                      </option>
                      <option value="Europe/London">Europe/London</option>
                    </select>
                  </div>
                  <div className="setting-control">
                    <label>
                      <b>Số task mỗi trang</b>
                      <small>Giảm số lượng để danh sách tải nhẹ hơn.</small>
                    </label>
                    <select
                      value={data.settings.pageSize}
                      onChange={(e) =>
                        save({
                          ...data,
                          settings: {
                            ...data.settings,
                            pageSize: Number(e.target.value),
                          },
                        })
                      }
                    >
                      {[3, 5, 8, 10, 20, 50].map((n) => (
                        <option key={n} value={n}>
                          {n} task
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="setting-control">
                    <label>
                      <b>Giao diện</b>
                      <small>Chủ đề hiển thị.</small>
                    </label>
                    <select
                      value={data.settings.theme}
                      onChange={(e) =>
                        save({
                          ...data,
                          settings: {
                            ...data.settings,
                            theme: e.target
                              .value as AppData["settings"]["theme"],
                          },
                        })
                      }
                    >
                      <option value="light">Sáng</option>
                      <option value="dark">Tối</option>
                      <option value="system">Theo hệ thống</option>
                    </select>
                  </div>
                  <div className="setting-control">
                    <label>
                      <b>Backup tự động hằng ngày</b>
                      <small>
                        Lưu tối đa 10 bản gần nhất trong bộ nhớ extension.
                      </small>
                    </label>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={data.settings.backupEnabled}
                        onChange={(e) =>
                          save({
                            ...data,
                            settings: {
                              ...data.settings,
                              backupEnabled: e.target.checked,
                            },
                          })
                        }
                      />
                      <span />
                    </label>
                  </div>
                  <div className="setting-note">
                    Chrome chạy service worker theo lịch của trình duyệt. Để
                    nhận nhắc đúng giờ, extension cần được cài đặt và không bị
                    tắt.
                  </div>
                </section>
              </div>
            )}
            {tab === "sheet-sync" && (
              <div className="settings-stack">
                <section className="panel settings-panel sheet-sync-panel">
                  <div className="section-head">
                    <div>
                      <h3>Google Sheet → Taskboard</h3>
                      <p>
                        Đồng bộ một chiều từ endpoint JSON của Apps Script vào
                        dữ liệu local.
                      </p>
                    </div>
                    <button
                      className="button primary"
                      disabled={syncBusy}
                      onClick={() => void runSheetSync()}
                    >
                      <RefreshCw size={15} className={syncBusy ? "spin" : ""} />
                      {syncBusy ? "Đang đọc Sheet..." : "Sync now"}
                    </button>
                  </div>
                  <div className="setting-control sheet-sync-control">
                    <label>
                      <b>Endpoint URL</b>
                      <small>
                        URL trả về đúng schema trong docs/SHEET_SYNC.md.
                      </small>
                    </label>
                    <input
                      className="sheet-sync-input"
                      value={data.settings.sheetSync.endpointUrl}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      onChange={(e) =>
                        save({
                          ...data,
                          settings: {
                            ...data.settings,
                            sheetSync: {
                              ...data.settings.sheetSync,
                              endpointUrl: e.target.value,
                            },
                          },
                        })
                      }
                    />
                  </div>
                  <div className="setting-control sheet-sync-control">
                    <label>
                      <b>Access token (tuỳ chọn)</b>
                      <small>
                        Chỉ lưu local; không ghi vào log hoặc payload task.
                      </small>
                    </label>
                    <input
                      className="sheet-sync-input sheet-sync-token-input"
                      type="password"
                      value={data.settings.sheetSync.accessToken ?? ""}
                      onChange={(e) =>
                        save({
                          ...data,
                          settings: {
                            ...data.settings,
                            sheetSync: {
                              ...data.settings.sheetSync,
                              accessToken: e.target.value,
                            },
                          },
                        })
                      }
                    />
                  </div>
                  <div className="setting-control sheet-sync-control">
                    <label>
                      <b>Tự sync khi mở Options</b>
                      <small>
                        Chạy cùng engine, có cooldown để tránh gọi lặp.
                      </small>
                    </label>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={data.settings.sheetSync.autoSyncOnOptionsOpen}
                        onChange={(e) =>
                          save({
                            ...data,
                            settings: {
                              ...data.settings,
                              sheetSync: {
                                ...data.settings.sheetSync,
                                autoSyncOnOptionsOpen: e.target.checked,
                              },
                            },
                          })
                        }
                      />
                      <span />
                    </label>
                  </div>
                  <div className="setting-control sheet-sync-control">
                    <label>
                      <b>Cooldown</b>
                      <small>
                        Khoảng cách tối thiểu giữa hai lần auto sync.
                      </small>
                    </label>
                    <input
                      className="number-input"
                      type="number"
                      min="5"
                      max="1440"
                      value={data.settings.sheetSync.cooldownMinutes}
                      onChange={(e) =>
                        save({
                          ...data,
                          settings: {
                            ...data.settings,
                            sheetSync: {
                              ...data.settings.sheetSync,
                              cooldownMinutes: Number(e.target.value),
                            },
                          },
                        })
                      }
                    />
                    <span>phút</span>
                  </div>
                  {syncPreview && (
                    <div className="setting-note">{syncPreview}</div>
                  )}
                  {data.settings.sheetSync.lastRun && (
                    <div className="setting-note">
                      Lần cuối: {data.settings.sheetSync.lastRun.status} ·{" "}
                      {data.settings.sheetSync.lastRun.updated} updated ·{" "}
                      {data.settings.sheetSync.lastRun.warnings} warnings
                    </div>
                  )}
                  <div className="setting-note">
                    Row trùng identity hoặc lỗi mapping không ghi đè local.
                    Trước mỗi lần apply, extension tạo backup local.
                  </div>
                </section>
              </div>
            )}
            {tab === "backup" && (
              <div className="backup-grid">
                <section className="panel transfer-panel">
                  <div className="transfer-icon">
                    <ArrowUpFromLine size={20} />
                  </div>
                  <h3>Import dữ liệu</h3>
                  <p>
                    Nhập backup JSON từ Taskboard. Dữ liệu sai định dạng được
                    báo và bỏ qua từng dòng.
                  </p>
                  <div className="segmented">
                    <button
                      className={importMode === "merge" ? "selected" : ""}
                      onClick={() => setImportMode("merge")}
                    >
                      Gộp dữ liệu
                    </button>
                    <button
                      className={importMode === "replace" ? "selected" : ""}
                      onClick={() => setImportMode("replace")}
                    >
                      Thay thế tất cả
                    </button>
                  </div>
                  <label className="button primary file-button">
                    <ArrowUpFromLine size={15} />
                    Chọn file JSON
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={importFile}
                    />
                  </label>
                  <small>
                    Chọn “Gộp” sẽ giữ task hiện tại; ID trùng được cấp lại.
                  </small>
                </section>
                <section className="panel transfer-panel">
                  <div className="transfer-icon">
                    <Download size={20} />
                  </div>
                  <h3>Export dữ liệu</h3>
                  <p>
                    Tải dữ liệu về thiết bị để sao lưu hoặc xử lý bằng công cụ
                    khác.
                  </p>
                  <button
                    className="button primary full-button"
                    onClick={exportJson}
                  >
                    <Download size={15} />
                    Export JSON đầy đủ
                  </button>
                  <button
                    className="button secondary full-button"
                    onClick={exportCsv}
                  >
                    <Download size={15} />
                    Export CSV task
                  </button>
                  <small>
                    JSON chứa task, member và cài đặt. CSV tương thích bảng
                    tính.
                  </small>
                </section>
                <section className="panel backup-history">
                  <div className="section-head">
                    <div>
                      <h3>Backup tự động</h3>
                      <p>Tối đa 10 bản gần nhất · một bản mỗi ngày.</p>
                    </div>
                    <span className="backup-count">{backups.length} / 10</span>
                  </div>
                  {backups.length ? (
                    backups.map((b, i) => (
                      <div className="backup-row" key={`${b.date}-${i}`}>
                        <div className="backup-date">
                          <CalendarDays size={16} />
                          <span>
                            <b>{b.date}</b>
                            <small>
                              {b.data.tasks.length} task ·{" "}
                              {b.data.members.length} thành viên
                            </small>
                          </span>
                        </div>
                        <button
                          className="button secondary small-button"
                          onClick={() => restoreBackup(b.data)}
                        >
                          Khôi phục
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="empty-inline">
                      Chưa có backup. Backup đầu tiên được tạo tự động.
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}
        <footer className="page-footer">
          Taskboard v1.0.0 <span>•</span> Dữ liệu lưu trên trình duyệt của bạn{" "}
          <span>•</span> by{" "}
          <a href="https://github.com/tqt97" target="_blank" rel="noreferrer">
            TuanTQ
          </a>
        </footer>
      </main>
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
      {confirmRequest && (
        <ConfirmDialog
          title={confirmRequest.title}
          message={confirmRequest.message}
          confirmLabel={confirmRequest.confirmLabel}
          onConfirm={confirmRequest.onConfirm}
          onCancel={() => setConfirmRequest(undefined)}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
