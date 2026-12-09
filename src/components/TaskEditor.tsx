import { FormEvent, useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Link, Plus, Trash2, X } from "lucide-react";
import {
  ChecklistItem,
  Member,
  Priority,
  STATUSES,
  TASK_SIZES,
  TASK_LEVELS,
  Task,
} from "../lib/types";
import {
  fromDateTimeInput,
  fromMilestoneDateTimeInput,
  isSafeHttpUrl,
  localDateTimeFull,
  toDateTimeInput,
  uid,
} from "../lib/format";
export function TaskEditor({
  task,
  members,
  onSave,
  onClose,
  timezone,
  displayName = "Bạn",
}: {
  task?: Task;
  members: Member[];
  onSave: (task: Task) => void;
  onClose: () => void;
  timezone: string;
  displayName?: string;
}) {
  const draft = task ?? {
    id: uid(),
    title: "",
    description: "",
    note: "",
    taskSize: "medium",
    durationHours: undefined,
    level: "medium",
    checklist: [],
    comments: [],
    releaseTracking: { qaChecks: [] },
    priority: "medium",
    status: "todo",
    memberIds: [],
    receivedAt: undefined,
    startAt: undefined,
    deadline: undefined,
    links: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const [value, setValue] = useState<Task>(draft);
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>(
    draft.checklist,
  );
  const [commentText, setCommentText] = useState("");
  const [qaQuestion, setQaQuestion] = useState("");
  const initialSnapshot = useRef(JSON.stringify(draft));
  const [error, setError] = useState("");
  const [copiedLink, setCopiedLink] = useState<string>();
  const modalRef = useRef<HTMLFormElement>(null);
  const selectableMembers = members.filter(
    (member) =>
      member.status !== "inactive" || value.memberIds.includes(member.id),
  );
  const activeMembers = members.filter(
    (member) => member.status !== "inactive",
  );
  const allActiveMembersSelected =
    activeMembers.length > 0 &&
    activeMembers.every((member) => value.memberIds.includes(member.id));
  const isDirty = () =>
    JSON.stringify(value) !== initialSnapshot.current ||
    JSON.stringify(checklistItems) !== JSON.stringify(draft.checklist) ||
    !!commentText.trim();
  const update = (key: keyof Task, next: unknown) =>
    setValue((v) => ({ ...v, [key]: next }));
  const releaseTracking = value.releaseTracking ?? { qaChecks: [] };
  const releaseReadiness = (() => {
    const missing: string[] = [];
    const staged = ["staging_up", "staging_review", "fix_bug", "release", "done"].includes(value.status);
    if (!staged) missing.push("Chưa lên Staging");
    if (value.status !== "done" && value.status !== "release") missing.push("Task chưa Done");
    const pending = releaseTracking.qaChecks.filter((check) => !check.confirmed).length;
    if (!releaseTracking.qaChecks.length) missing.push("Chưa thiết lập câu hỏi QA");
    if (pending) missing.push(`Còn ${pending} câu QA chưa xác nhận`);
    if (!releaseTracking.releaseNote?.trim()) missing.push("Thiếu release note");
    return { ready: missing.length === 0, missing };
  })();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const title = value.title.trim();
    if (!title) {
      setError("Tiêu đề không được để trống.");
      return;
    }
    if (value.deadline && Number.isNaN(Date.parse(value.deadline))) {
      setError("Deadline không hợp lệ.");
      return;
    }
    if (
      value.durationHours !== undefined &&
      (!Number.isFinite(value.durationHours) || value.durationHours <= 0)
    ) {
      setError("Thời gian thực hiện phải lớn hơn 0 giờ.");
      return;
    }
    if (
      value.startAt &&
      value.deadline &&
      new Date(value.startAt).getTime() > new Date(value.deadline).getTime()
    ) {
      setError("Ngày bắt đầu không được sau deadline.");
      return;
    }
    setError("");
    const checklist = checklistItems.filter((item) => item.text.trim());
    const comments = commentText.trim()
      ? [
          ...value.comments,
          {
            id: uid(),
            content: commentText.trim(),
            author: displayName.trim() || "Bạn",
            createdAt: new Date().toISOString(),
          },
        ]
      : value.comments;
    onSave({
      ...value,
      title,
      note: value.note?.trim() || undefined,
      checklist,
      comments,
      releaseTracking,
      updatedAt: new Date().toISOString(),
    });
  };
  const closeFromBackdrop = () => {
    if (isDirty() && !confirm("Bạn có thay đổi chưa lưu. Đóng form này?"))
      return;
    onClose();
  };
  const closeEditor = () => {
    if (isDirty() && !confirm("Bạn có thay đổi chưa lưu. Đóng form này?"))
      return;
    onClose();
  };
  const closeEditorRef = useRef(closeEditor);
  closeEditorRef.current = closeEditor;
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        modalRef.current?.querySelectorAll<HTMLElement>(
          'button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => !element.hasAttribute("disabled"));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeEditorRef.current();
      }
      if (event.key === "Tab") {
        const items = focusable();
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.setTimeout(() => focusable()[0]?.focus(), 0);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, []);
  const links = [
    ["pr", "Pull request"],
    ["spec", "Spec"],
    ["design", "Design"],
    ["bug", "Bug"],
    ["testcase", "Testcase"],
  ];
  const updateChecklistItem = (id: string, patch: Partial<ChecklistItem>) =>
    setChecklistItems((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  const addChecklistItem = () =>
    setChecklistItems((items) => [
      ...items,
      { id: uid(), text: "", done: false },
    ]);
  const removeChecklistItem = (id: string) =>
    setChecklistItems((items) => items.filter((item) => item.id !== id));
  const copyLink = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(key);
      window.setTimeout(() => setCopiedLink(undefined), 1600);
    } catch {
      setError(
        "Không thể copy link. Hãy kiểm tra quyền clipboard của trình duyệt.",
      );
    }
  };
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && closeFromBackdrop()}
    >
      <form
        ref={modalRef}
        className="modal task-form"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-editor-title"
        onSubmit={submit}
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">{task ? "CẬP NHẬT TASK" : "TASK MỚI"}</p>
            <h2 id="task-editor-title">
              {task ? "Chỉnh sửa task" : "Tạo task nhanh"}
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={closeEditor}>
            <X size={18} />
          </button>
        </div>
        <div className="form-section-head">
          <span className="form-section-index">01</span>
          <div>
            <h3>Thông tin task</h3>
            <p>Task này cần hoàn thành điều gì?</p>
          </div>
        </div>
        <label className="field">
          <span>
            Tiêu đề <i>*</i>
          </span>
          <input
            autoFocus
            value={value.title}
            onChange={(e) => update("title", e.target.value)}
            placeholder="Ví dụ: Hoàn thiện màn hình đăng nhập"
            required
            maxLength={180}
          />
        </label>
        <label className="field">
          <span>Mô tả</span>
          <textarea
            value={value.description}
            onChange={(e) => update("description", e.target.value)}
            placeholder="Mục tiêu, phạm vi và kết quả mong đợi…"
            rows={3}
            maxLength={5000}
          />
        </label>
        <div className="form-grid task-meta-grid">
          <label className="field">
            <span>Loại task</span>
            <select
              value={value.taskSize}
              onChange={(e) => update("taskSize", e.target.value)}
            >
              {TASK_SIZES.map((size) => (
                <option key={size.id} value={size.id}>
                  {size.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Độ khó task</span>
            <select
              value={value.level}
              onChange={(e) => update("level", e.target.value)}
            >
              {TASK_LEVELS.map((level) => (
                <option key={level.id} value={level.id}>
                  {level.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Trạng thái</span>
            <select
              value={value.status}
              onChange={(e) => update("status", e.target.value)}
            >
              {STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Ưu tiên</span>
            <select
              value={value.priority}
              onChange={(e) => update("priority", e.target.value as Priority)}
            >
              {(["urgent", "high", "medium", "low"] as const).map((p) => (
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
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              Thời gian thực hiện <small>(giờ)</small>
            </span>
            <input
              type="number"
              min="0.25"
              max="10000"
              step="0.25"
              value={value.durationHours ?? ""}
              onChange={(e) =>
                update(
                  "durationHours",
                  e.target.value ? Number(e.target.value) : undefined,
                )
              }
              placeholder="Ví dụ: 1.5"
            />
          </label>
        </div>
        <div className="form-section-head">
          <span className="form-section-index">02</span>
          <div>
            <h3>Kế hoạch thời gian</h3>
            <p>Ghi nhận ngày nhận task, bắt đầu và các mốc triển khai.</p>
          </div>
        </div>
        <div className="form-grid date-range-grid">
          <label className="field">
            <span>Ngày nhận task</span>
            <input
              type="datetime-local"
              value={toDateTimeInput(value.receivedAt, timezone)}
              onChange={(e) =>
                update(
                  "receivedAt",
                  e.target.value
                    ? fromDateTimeInput(e.target.value, timezone)
                    : undefined,
                )
              }
            />
          </label>
          <label className="field">
            <span>Ngày bắt đầu</span>
            <input
              type="datetime-local"
              value={toDateTimeInput(value.startAt, timezone)}
              onChange={(e) =>
                update(
                  "startAt",
                  e.target.value
                    ? fromDateTimeInput(e.target.value, timezone)
                    : undefined,
                )
              }
            />
          </label>
          <label className="field deadline-field">
            <span>Deadline</span>
            <input
              type="datetime-local"
              value={toDateTimeInput(value.deadline, timezone)}
              onChange={(e) =>
                update(
                  "deadline",
                  e.target.value
                    ? fromDateTimeInput(e.target.value, timezone)
                    : undefined,
                )
              }
            />
          </label>
        </div>
        <div className="form-grid milestone-grid">
          {(
            [
              ["devup", "Devup"],
              ["staging", "Staging up"],
              ["release", "Release"],
            ] as const
          ).map(([key, label]) => (
            <label className="field" key={key}>
              <span>{label}</span>
              <input
                type="datetime-local"
                value={toDateTimeInput(value[key], timezone)}
                onChange={(e) =>
                  update(
                    key,
                    e.target.value
                      ? fromMilestoneDateTimeInput(
                          e.target.value,
                          timezone,
                          !value[key],
                        )
                      : undefined,
                  )
                }
              />
            </label>
          ))}
        </div>
        <div className="form-section-head">
          <span className="form-section-index">03</span>
          <div>
            <h3>Thực thi</h3>
            <p>Ai làm và các bước cần hoàn thành.</p>
          </div>
        </div>
        <div className="field">
          <div className="member-picker-head">
            <span>Thành viên</span>
            <button
              type="button"
              className="member-select-all"
              disabled={!activeMembers.length}
              aria-pressed={allActiveMembersSelected}
              onClick={() =>
                update(
                  "memberIds",
                  allActiveMembersSelected
                    ? value.memberIds.filter(
                        (id) =>
                          !activeMembers.some((member) => member.id === id),
                      )
                    : [
                        ...new Set([
                          ...value.memberIds,
                          ...activeMembers.map((member) => member.id),
                        ]),
                      ],
                )
              }
            >
              <Check size={13} />
              {allActiveMembersSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
            </button>
          </div>
          <div className="member-picker">
            {selectableMembers.length ? (
              selectableMembers.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  className={`member-chip ${value.memberIds.includes(m.id) ? "selected" : ""}`}
                  onClick={() =>
                    update(
                      "memberIds",
                      value.memberIds.includes(m.id)
                        ? value.memberIds.filter((id) => id !== m.id)
                        : [...value.memberIds, m.id],
                    )
                  }
                >
                  <span className="avatar" style={{ background: m.color }}>
                    {m.name.slice(0, 1).toUpperCase()}
                  </span>
                  {m.name}
                </button>
              ))
            ) : (
              <small className="muted">
                Chưa có thành viên đang hoạt động. Thêm hoặc kích hoạt trong
                phần Cài đặt.
              </small>
            )}
          </div>
        </div>
        <div className="field">
          <span>Checklist</span>
          <div className="checklist-editor">
            {checklistItems.map((item) => (
              <div className="checklist-editor-row" key={item.id}>
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={(e) =>
                    updateChecklistItem(item.id, { done: e.target.checked })
                  }
                  aria-label="Đánh dấu checklist"
                />
                <input
                  value={item.text}
                  onChange={(e) =>
                    updateChecklistItem(item.id, { text: e.target.value })
                  }
                  placeholder="Việc cần hoàn thành"
                  maxLength={300}
                />
                <button
                  type="button"
                  className="icon-button checklist-remove"
                  onClick={() => removeChecklistItem(item.id)}
                  aria-label="Xóa checklist item"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="text-button checklist-add"
              onClick={addChecklistItem}
            >
              <Plus size={14} />
              Thêm bước
            </button>
          </div>
        </div>
        <div className="form-section-head">
          <span className="form-section-index">04</span>
          <div>
            <h3>Context & liên kết</h3>
            <p>Thông tin giúp task dễ tiếp tục và dễ review.</p>
          </div>
        </div>
        <div className="field">
          <span>Liên kết</span>
          <div className="form-grid link-grid">
            {links.map(([key, label]) => (
              <label className="link-field" key={key}>
                <Link size={14} />
                <span className="link-field-label">{label}</span>
                <input
                  type="url"
                  value={value.links[key as keyof Task["links"]] ?? ""}
                  onChange={(e) =>
                    update("links", { ...value.links, [key]: e.target.value })
                  }
                  placeholder={label}
                />
                {isSafeHttpUrl(value.links[key as keyof Task["links"]]) && (
                  <span className="link-actions">
                    <button
                      type="button"
                      className="link-action"
                      aria-label={`Copy ${label}`}
                      title="Copy link"
                      onClick={() =>
                        copyLink(
                          key,
                          value.links[key as keyof Task["links"]] ?? "",
                        )
                      }
                    >
                      <Copy size={13} />
                    </button>
                    <a
                      className="link-action"
                      href={value.links[key as keyof Task["links"]]}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Mở ${label} trong tab mới`}
                      title="Mở tab mới"
                    >
                      <ExternalLink size={13} />
                    </a>
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>
        {copiedLink && <p className="link-copied">Đã copy link.</p>}
        <label className="field">
          <span>Note trạng thái hiện tại</span>
          <textarea
            value={value.note ?? ""}
            onChange={(e) => update("note", e.target.value)}
            placeholder="Ví dụ: Đang chờ khách hàng confirm…"
            rows={2}
            maxLength={1000}
          />
        </label>
        <label className="field">
          <span>Thêm comment vào lịch sử</span>
          <textarea
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Ví dụ: Đã gửi khách hàng lúc 10:30…"
            rows={2}
            maxLength={1000}
          />
        </label>
        {value.comments.length > 0 && (
          <div className="comment-history" aria-label="Lịch sử comment">
            {value.comments
              .slice()
              .reverse()
              .slice(0, 5)
              .map((comment) => (
                <div className="comment-history-item" key={comment.id}>
                  <b>{comment.author}</b>
                  <small>
                    {localDateTimeFull(comment.createdAt, timezone)}
                  </small>
                  <p>{comment.content}</p>
                </div>
              ))}
          </div>
        )}
        <div className="form-section-head">
          <span className="form-section-index">05</span>
          <div>
            <h3>Release readiness</h3>
            <p>Task cần lên Staging, Done, xác nhận QA và có release note.</p>
          </div>
        </div>
        <div className={`release-readiness ${releaseReadiness.ready ? "ready" : "pending"}`}>
          <b>{releaseTracking.releasedAt ? "Đã release" : releaseReadiness.ready ? "Sẵn sàng release" : "Chưa đủ điều kiện release"}</b>
          {!releaseReadiness.ready && <span>{releaseReadiness.missing.join(" · ")}</span>}
        </div>
        <div className="field">
          <span>Checklist QA</span>
          {releaseTracking.qaChecks.map((check) => (
            <label className="release-qa-row" key={check.id}>
              <input type="checkbox" checked={check.confirmed} onChange={(e) => update("releaseTracking", {
                ...releaseTracking,
                qaChecks: releaseTracking.qaChecks.map((item) => item.id === check.id
                  ? { ...item, confirmed: e.target.checked, confirmedBy: e.target.checked ? (displayName.trim() || "Bạn") : undefined, confirmedAt: e.target.checked ? new Date().toISOString() : undefined }
                  : item),
              })} />
              <span className={check.confirmed ? "completed" : ""}>{check.question}</span>
              {check.confirmed && <small>{check.confirmedBy || "Bạn"} · {check.confirmedAt ? localDateTimeFull(check.confirmedAt, timezone) : "đã xác nhận"}</small>}
              <button type="button" className="icon-button checklist-remove" aria-label="Xóa câu QA" onClick={() => update("releaseTracking", { ...releaseTracking, qaChecks: releaseTracking.qaChecks.filter((item) => item.id !== check.id) })}><Trash2 size={13} /></button>
            </label>
          ))}
          <div className="release-qa-add">
            <input value={qaQuestion} onChange={(e) => setQaQuestion(e.target.value)} placeholder="Thêm câu QA bắt buộc" maxLength={300} />
            <button type="button" className="text-button" disabled={!qaQuestion.trim()} onClick={() => {
              update("releaseTracking", { ...releaseTracking, qaChecks: [...releaseTracking.qaChecks, { id: uid(), question: qaQuestion.trim(), confirmed: false }] });
              setQaQuestion("");
            }}><Plus size={14} /> Thêm</button>
          </div>
        </div>
        <label className="field">
          <span>Release note <small>(nội dung hoặc link)</small></span>
          <textarea value={releaseTracking.releaseNote ?? ""} onChange={(e) => update("releaseTracking", { ...releaseTracking, releaseNote: e.target.value })} placeholder="Tóm tắt thay đổi hoặc dán link release note…" rows={3} maxLength={5000} />
        </label>
        <label className="release-mark-row">
          <input type="checkbox" checked={!!releaseTracking.releasedAt} disabled={!releaseReadiness.ready && !releaseTracking.releasedAt} onChange={(e) => update("releaseTracking", { ...releaseTracking, releasedAt: e.target.checked ? new Date().toISOString() : undefined, releasedBy: e.target.checked ? (displayName.trim() || "Bạn") : undefined })} />
          <span>Đánh dấu đã release</span>
          {!releaseReadiness.ready && !releaseTracking.releasedAt && <small>Hoàn thành các điều kiện phía trên để bật.</small>}
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="button secondary"
            onClick={closeEditor}
          >
            Hủy
          </button>
          <button className="button primary">
            <Plus size={16} />
            {task ? "Lưu thay đổi" : "Tạo task"}
          </button>
        </div>
      </form>
    </div>
  );
}
