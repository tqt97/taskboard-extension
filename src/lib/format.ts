import { ChecklistItem, Task } from "./types";

export const uid = () => crypto.randomUUID();
export function checklistFromText(
  text: string,
  current: ChecklistItem[],
): ChecklistItem[] {
  const available = [...current];
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((itemText) => {
      const matchIndex = available.findIndex(
        (item) => item.text.trim() === itemText,
      );
      if (matchIndex === -1) return { id: uid(), text: itemText, done: false };
      const [match] = available.splice(matchIndex, 1);
      return { ...match, text: itemText };
    });
}
export function releaseReadiness(task: Task) {
  const missing: string[] = [];
  const staged =
    task.status === "staging_up" ||
    task.status === "staging_review" ||
    task.status === "fix_bug" ||
    task.status === "release" ||
    task.status === "done";
  if (!staged) missing.push("Chưa lên Staging");
  if (task.status !== "done" && task.status !== "release")
    missing.push("Task chưa Done");
  const pendingQa = task.releaseTracking.qaChecks.filter(
    (check) => !check.confirmed,
  ).length;
  if (!task.releaseTracking.qaChecks.length) missing.push("Chưa thiết lập câu hỏi QA");
  if (pendingQa) missing.push(`Còn ${pendingQa} câu QA chưa xác nhận`);
  if (!task.releaseTracking.releaseNote?.trim())
    missing.push("Thiếu release note");
  return {
    ready: missing.length === 0,
    missing,
    released: !!task.releaseTracking.releasedAt,
    pendingQa,
  };
}
const priorityWeight: Record<Task["priority"], number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};
export function compareTasksByUrgency(a: Task, b: Task, now = Date.now()) {
  const scheduleAt = (task: Task) => {
    const date = getTaskSchedule(task, now).date;
    return date ? new Date(date).getTime() : Infinity;
  };
  const bucket = (task: Task) => {
    const schedule = getTaskSchedule(task, now);
    if (!schedule.activeMilestone) return 3;
    const due = scheduleAt(task);
    if (schedule.overdue) return 0;
    if (due - now <= 7 * 86_400_000) return 1;
    return 2;
  };
  const bucketDiff = bucket(a) - bucket(b);
  if (bucketDiff) return bucketDiff;
  const scheduleDiff = scheduleAt(a) - scheduleAt(b);
  if (scheduleDiff) return scheduleDiff;
  const priorityDiff = priorityWeight[a.priority] - priorityWeight[b.priority];
  if (priorityDiff) return priorityDiff;
  return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
}
export function compareTasksByDate(
  a: Task,
  b: Task,
  sortBy: "deadline" | "receivedAt" | "startAt" | "updatedAt",
) {
  const aDate = Date.parse(a[sortBy] ?? "");
  const bDate = Date.parse(b[sortBy] ?? "");
  const aMissing = Number.isNaN(aDate);
  const bMissing = Number.isNaN(bDate);
  if (aMissing !== bMissing) return aMissing ? 1 : -1;
  if (aMissing) return 0;
  const newestFirst = sortBy === "receivedAt" || sortBy === "updatedAt";
  return newestFirst ? bDate - aDate : aDate - bDate;
}
export function getTaskSchedule(task: Task, now = Date.now()) {
  const milestone =
    task.status === "dev_up" ||
    task.status === "devup_review" ||
    task.status === "fix_sr"
      ? ("staging" as const)
      : task.status === "staging_up" ||
          task.status === "staging_review" ||
          task.status === "fix_bug"
        ? ("release" as const)
        : task.status === "release"
          ? ("release" as const)
          : task.devup
            ? ("devup" as const)
            : ("deadline" as const);
  const labels = {
    deadline: "Deadline",
    devup: "Devup",
    staging: "Staging up",
    release: "Release",
  } as const;
  const date = task[milestone];
  const timestamp = date ? Date.parse(date) : NaN;
  return {
    label: task.status === "done" ? "Hoàn thành" : labels[milestone],
    milestone,
    activeMilestone:
      task.status === "done" || task.status === "release"
        ? undefined
        : milestone,
    date,
    overdue:
      task.status !== "done" &&
      task.status !== "release" &&
      Number.isFinite(timestamp) &&
      timestamp < now,
  };
}
export function isSafeHttpUrl(value: string | undefined): value is string {
  if (!value?.trim()) return false;
  try {
    const protocol = new URL(value.trim()).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}
export function localDateTime(value?: string, timezone = "Asia/Ho_Chi_Minh") {
  if (!value) return "Chưa đặt";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Ngày không hợp lệ";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: timezone,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
export function localDateTimeFull(
  value?: string,
  timezone = "Asia/Ho_Chi_Minh",
) {
  if (!value) return "Chưa đặt";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Ngày không hợp lệ";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: timezone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}
function zonedParts(value: Date, timezone: string) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(value)
      .map((part) => [part.type, part.value]),
  ) as Record<string, string>;
}
export function toDateTimeInput(value: string | undefined, timezone: string) {
  if (!value) return "";
  const parts = zonedParts(new Date(value), timezone);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export function fromDateTimeInput(value: string, timezone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return "";
  const [, year, month, day, hour, minute] = match;
  const wallTime = Date.UTC(+year, +month - 1, +day, +hour, +minute);
  let instant = wallTime;
  for (let i = 0; i < 3; i++) {
    const parts = zonedParts(new Date(instant), timezone);
    const renderedWallTime = Date.UTC(
      +parts.year,
      +parts.month - 1,
      +parts.day,
      +parts.hour,
      +parts.minute,
    );
    instant = wallTime - (renderedWallTime - instant);
  }
  return new Date(instant).toISOString();
}
export function fromMilestoneDateTimeInput(
  value: string,
  timezone: string,
  isNew = false,
) {
  const defaultedValue = isNew
    ? value.replace(/T\d{2}:\d{2}$/, "T12:00")
    : value;
  return fromDateTimeInput(defaultedValue, timezone);
}
export function timeRemaining(value?: string) {
  if (!value) return "Chưa đặt";
  const delta = new Date(value).getTime() - Date.now();
  const days = Math.ceil(delta / 86_400_000);
  if (delta < 0) return "Quá hạn";
  if (days === 0) return "Hôm nay";
  if (days === 1) return "Ngày mai";
  return `Còn ${days} ngày`;
}
export function formatDuration(hours?: number) {
  if (!hours || hours <= 0) return "Chưa đặt";
  const totalMinutes = Math.round(hours * 60);
  const wholeHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (wholeHours) parts.push(`${wholeHours} giờ`);
  if (minutes) parts.push(`${minutes} phút`);
  return parts.join(" ") || "Chưa đặt";
}
