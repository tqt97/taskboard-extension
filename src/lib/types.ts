export type Status =
  | "todo"
  | "in_progress"
  | "review"
  | "dev_up"
  | "devup_review"
  | "fix_sr"
  | "staging_up"
  | "staging_review"
  | "fix_bug"
  | "release"
  | "done";
export const STATUS_IDS: Status[] = [
  "todo",
  "in_progress",
  "review",
  "dev_up",
  "devup_review",
  "fix_sr",
  "staging_up",
  "staging_review",
  "fix_bug",
  "release",
  "done",
];
export const LEGACY_STATUS_ALIASES: Record<string, Status> = {
  waiting_jp_confirm: "devup_review",
};
export function normalizeStatus(value: unknown): Status {
  const raw = typeof value === "string" ? value : "";
  const status = LEGACY_STATUS_ALIASES[raw] ?? raw;
  return STATUS_IDS.includes(status as Status) ? (status as Status) : "todo";
}
export type Priority = "low" | "medium" | "high" | "urgent";
export type TaskLevel = "easy" | "medium" | "hard" | "expert";
export type TaskSize = "small" | "medium" | "large";
export type MilestoneKey = "deadline" | "devup" | "staging" | "release";
export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}
export interface TaskComment {
  id: string;
  content: string;
  author: string;
  createdAt: string;
}
export interface QaCheck {
  id: string;
  question: string;
  confirmed: boolean;
  confirmedBy?: string;
  confirmedAt?: string;
}
export interface ReleaseTracking {
  qaChecks: QaCheck[];
  releaseNote?: string;
  releasedAt?: string;
  releasedBy?: string;
}
export interface Member {
  id: string;
  name: string;
  color: string;
  status: "active" | "inactive";
  createdAt: string;
}
export interface Task {
  id: string;
  title: string;
  description: string;
  note?: string;
  taskSize: TaskSize;
  durationHours?: number;
  level: TaskLevel;
  checklist: ChecklistItem[];
  comments: TaskComment[];
  archivedAt?: string;
  snoozedUntil?: string;
  priority: Priority;
  status: Status;
  memberIds: string[];
  receivedAt?: string;
  startAt?: string;
  deadline?: string;
  devup?: string;
  staging?: string;
  release?: string;
  links: {
    pr?: string;
    spec?: string;
    design?: string;
    bug?: string;
    testcase?: string;
  };
  createdAt: string;
  updatedAt: string;
  source?: TaskSource;
  actualTimeHours?: number;
  actualTimeRaw?: string;
  sourceNote?: string;
  sourceReferences?: { label: string; value: string }[];
  releaseTracking: ReleaseTracking;
}
export interface TaskSource {
  system: "google_sheets";
  spreadsheetId: string;
  sheetId: number;
  externalId: string;
  rowNumber?: number;
  sourceHash?: string;
  syncedAt?: string;
  rawStatus?: string;
  rawPriority?: string;
  rawTaskType?: string;
  sourceFields?: Record<string, string | null>;
  mappingVersion: 1;
  identityConfidence?: "high" | "low";
}
export interface SheetSyncSettings {
  endpointUrl: string;
  accessToken?: string;
  autoSyncOnOptionsOpen: boolean;
  cooldownMinutes: number;
  lastRun?: SyncRunSummary;
}
export interface SyncRunSummary {
  startedAt: string;
  finishedAt?: string;
  status: "success" | "partial" | "failed";
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  warnings: number;
  errors: number;
  sourceGeneratedAt?: string;
  message?: string;
}
export interface ReminderRule {
  enabled: boolean;
  amount: number;
  unit: "hours" | "days";
}
export interface Settings {
  timezone: string;
  displayName: string;
  reminders: Record<MilestoneKey, ReminderRule>;
  pageSize: number;
  backupEnabled: boolean;
  theme: "light" | "dark" | "system";
  sheetSync: SheetSyncSettings;
}
export interface AppData {
  schemaVersion: 1;
  tasks: Task[];
  members: Member[];
  settings: Settings;
  updatedAt: string;
}
export interface BackupSnapshot {
  date: string;
  data: AppData;
}
export const STATUSES: { id: Status; label: string }[] = [
  { id: "todo", label: "Todo" },
  { id: "in_progress", label: "In progress" },
  { id: "review", label: "Review" },
  { id: "dev_up", label: "Dev up" },
  { id: "devup_review", label: "Devup review" },
  { id: "fix_sr", label: "Fix SR" },
  { id: "staging_up", label: "Staging up" },
  { id: "staging_review", label: "Staging up review" },
  { id: "fix_bug", label: "Fix bug" },
  { id: "release", label: "Release" },
  { id: "done", label: "Done" },
];
export const PRIORITIES: { id: Priority; label: string }[] = [
  { id: "urgent", label: "Khẩn cấp" },
  { id: "high", label: "Cao" },
  { id: "medium", label: "Trung bình" },
  { id: "low", label: "Thấp" },
];
export const TASK_LEVELS: { id: TaskLevel; label: string }[] = [
  { id: "easy", label: "Dễ" },
  { id: "medium", label: "Trung bình" },
  { id: "hard", label: "Khó" },
  { id: "expert", label: "Rất khó" },
];
export const TASK_SIZES: { id: TaskSize; label: string }[] = [
  { id: "small", label: "Nhỏ" },
  { id: "medium", label: "Trung bình" },
  { id: "large", label: "To" },
];
export const MILESTONES: { id: MilestoneKey; label: string }[] = [
  { id: "deadline", label: "Deadline" },
  { id: "devup", label: "Devup" },
  { id: "staging", label: "Staging up" },
  { id: "release", label: "Release" },
];
export const DEFAULT_SETTINGS: Settings = {
  timezone: "Asia/Ho_Chi_Minh",
  displayName: "Bạn",
  reminders: {
    deadline: { enabled: true, amount: 1, unit: "days" },
    devup: { enabled: true, amount: 2, unit: "hours" },
    staging: { enabled: true, amount: 2, unit: "hours" },
    release: { enabled: true, amount: 1, unit: "days" },
  },
  pageSize: 8,
  backupEnabled: true,
  theme: "light",
  sheetSync: {
    endpointUrl: "",
    autoSyncOnOptionsOpen: false,
    cooldownMinutes: 30,
  },
};
export const EMPTY_DATA: AppData = {
  schemaVersion: 1,
  tasks: [],
  members: [],
  settings: DEFAULT_SETTINGS,
  updatedAt: new Date().toISOString(),
};
