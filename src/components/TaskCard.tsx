import { useState } from "react";
import {
  CalendarClock,
  Copy,
  ExternalLink,
  MessageSquareText,
  MoreHorizontal,
  Users,
} from "lucide-react";
import { Member, STATUSES, TASK_LEVELS, TASK_SIZES, Task } from "../lib/types";
import {
  formatDuration,
  isSafeHttpUrl,
  localDateTime,
  getTaskSchedule,
  timeRemaining,
  releaseReadiness,
} from "../lib/format";
export function TaskCard({
  task,
  members,
  onEdit,
  onDelete,
  onArchive,
  onSnooze,
  onToggleChecklist,
  timezone = "Asia/Ho_Chi_Minh",
  compact = false,
}: {
  task: Task;
  members: Member[];
  onEdit: () => void;
  onDelete: () => void;
  onArchive?: () => void;
  onSnooze?: () => void;
  onToggleChecklist?: (itemId: string) => void;
  timezone?: string;
  compact?: boolean;
}) {
  const [copiedLink, setCopiedLink] = useState("");
  const assigned = members.filter((m) => task.memberIds.includes(m.id));
  const schedule = getTaskSchedule(task);
  const release = releaseReadiness(task);
  const validLinks = Object.entries(task.links).filter(([, url]) =>
    isSafeHttpUrl(url),
  );
  const copyLink = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(key);
      window.setTimeout(() => setCopiedLink(""), 1600);
    } catch {
      // Clipboard permission can be unavailable in a preview browser.
    }
  };
  const linkItems = (compact ? validLinks : validLinks.slice(0, 3)).map(
    ([key, url]) => (
      <span className="task-link-group" key={key}>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="small-link"
          title="Mở tab mới"
        >
          <ExternalLink size={12} />
          {
            (
              {
                pr: "PR",
                spec: "Spec",
                design: "Design",
                bug: "Bug",
                testcase: "Testcase",
              } as Record<string, string>
            )[key]
          }
        </a>
        <button
          type="button"
          className="copy-link-button"
          aria-label="Copy link"
          title={copiedLink === key ? "Đã copy" : "Copy link"}
          onClick={() => copyLink(key, url)}
        >
          <Copy size={11} />
        </button>
      </span>
    ),
  );
  return (
    <article className={`task-card ${compact ? "compact" : ""}`}>
      <div className="task-top">
        <span
          className={`priority-dot ${task.priority}`}
          title={task.priority}
        />
        <span className={`status-pill ${task.status}`}>
          {STATUSES.find((status) => status.id === task.status)?.label}
        </span>
        <span className={`level-pill ${task.level}`}>
          {TASK_LEVELS.find((level) => level.id === task.level)?.label}
        </span>
        <span className={`task-size-pill ${task.taskSize}`}>
          {TASK_SIZES.find((size) => size.id === task.taskSize)?.label}
        </span>
        <button
          className="icon-button more-button"
          aria-label="Chỉnh sửa task"
          onClick={onEdit}
        >
          <MoreHorizontal size={18} />
        </button>
      </div>
      <button className="task-title" onClick={onEdit}>
        {task.title}
      </button>
      {!compact && task.description && (
        <p className="task-description">{task.description}</p>
      )}
      {task.note && (
        <p className="task-note">
          <MessageSquareText size={13} />
          <span>{task.note}</span>
        </p>
      )}
      {task.status === "done" && (
        <p className={`release-card-health ${release.ready ? "ready" : "pending"}`}>
          {release.released ? "✓ Released" : release.ready ? "✓ Đủ điều kiện release" : `Release còn thiếu: ${release.missing.join(" · ")}`}
        </p>
      )}
      {task.checklist.length > 0 && onToggleChecklist ? (
        <div className="task-checklist-list">
          {task.checklist.map((item) => (
            <label className="task-checklist-item" key={item.id}>
              <input
                type="checkbox"
                checked={item.done}
                onChange={() => onToggleChecklist(item.id)}
              />
              <span className={item.done ? "completed" : ""}>{item.text}</span>
            </label>
          ))}
        </div>
      ) : (
        task.checklist.length > 0 && (
          <p className="task-checklist">
            ✓ {task.checklist.filter((item) => item.done).length}/
            {task.checklist.length} checklist
          </p>
        )
      )}
      {!compact && task.comments.length > 0 && (
        <p className="task-comment-count">
          {task.comments.length} comment gần nhất: “
          {task.comments[task.comments.length - 1].content}”
        </p>
      )}
      <div className="task-meta">
        {task.receivedAt && (
          <span>Nhận task: {localDateTime(task.receivedAt, timezone)}</span>
        )}
        {task.durationHours && (
          <span>Thực hiện: {formatDuration(task.durationHours)}</span>
        )}
        <span className={schedule.overdue ? "overdue" : ""}>
          <CalendarClock size={14} />
          {schedule.label}: {localDateTime(schedule.date, timezone)}{" "}
          <b>
            ·{" "}
            {task.status === "done" || task.status === "release"
              ? "Đã hoàn thành"
              : timeRemaining(schedule.date)}
          </b>
        </span>
        {assigned.length > 0 && (
          <span>
            <Users size={14} />
            {assigned.map((m) => m.name).join(", ")}
          </span>
        )}
      </div>
      {compact && validLinks.length > 0 && (
        <div className="task-links" aria-label="Liên kết">
          {linkItems}
        </div>
      )}
      {!compact && (
        <div className="task-foot">
          {linkItems}
          <button className="text-button delete-link" onClick={onDelete}>
            Xóa
          </button>
          {onSnooze && task.status !== "done" && (
            <button className="text-button" onClick={onSnooze}>
              Nhắc lại 1h
            </button>
          )}
          {onArchive && (
            <button className="text-button" onClick={onArchive}>
              {task.archivedAt ? "Khôi phục" : "Lưu trữ"}
            </button>
          )}
        </div>
      )}
    </article>
  );
}
