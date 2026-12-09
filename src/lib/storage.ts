import {
  AppData,
  BackupSnapshot,
  DEFAULT_SETTINGS,
  EMPTY_DATA,
  Member,
  Priority,
  normalizeStatus,
  TaskLevel,
  TaskSize,
  Task,
} from "./types";
import { isSafeHttpUrl } from "./format";

const DATA_KEY = "taskboard_data_v1";
const TASKS_KEY = "taskboard_tasks_v1";
const MEMBERS_KEY = "taskboard_members_v1";
const SETTINGS_KEY = "taskboard_settings_v1";
const META_KEY = "taskboard_meta_v1";
const BACKUP_KEY = "taskboard_daily_backups_v1";
const isExtension = typeof chrome !== "undefined" && !!chrome.storage?.local;
const validPriorities = new Set<Priority>(["low", "medium", "high", "urgent"]);
const validLevels = new Set<TaskLevel>(["easy", "medium", "hard", "expert"]);
const validTaskSizes = new Set<TaskSize>(["small", "medium", "large"]);
const validThemes = new Set<AppData["settings"]["theme"]>([
  "light",
  "dark",
  "system",
]);
const linkKeys = new Set(["pr", "spec", "design", "bug", "testcase"]);
let writeQueue = Promise.resolve();

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function validTimezone(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

function normalizeMember(value: unknown, fallbackIndex: number): Member | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (!name) return null;
  return {
    id: value.id,
    name: name.slice(0, 80),
    color:
      typeof value.color === "string" && value.color.trim()
        ? value.color
        : ["#6778e8", "#29a785", "#e58c48", "#cf5d76", "#8c68c7"][
            fallbackIndex % 5
          ],
    status: value.status === "inactive" ? "inactive" : "active",
    createdAt: validDate(value.createdAt)
      ? value.createdAt
      : new Date().toISOString(),
  };
}

function normalizeLinks(value: unknown): Task["links"] {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([key, url]) =>
        linkKeys.has(key) && typeof url === "string" && isSafeHttpUrl(url),
    ),
  ) as Task["links"];
}

function normalizeTask(
  value: unknown,
  memberIds: Set<string>,
  fallbackIndex: number,
): Task | null {
  if (!isRecord(value)) return null;
  const title = typeof value.title === "string" ? value.title.trim() : "";
  const deadline =
    value.deadline === undefined || value.deadline === ""
      ? undefined
      : validDate(value.deadline)
        ? value.deadline
        : null;
  if (!title || deadline === null) return null;
  const source = isRecord(value.source) ? value.source : undefined;
  const sourceFields: Record<string, string | null> | undefined = isRecord(
    source?.sourceFields,
  )
    ? Object.fromEntries(
        Object.entries(source.sourceFields).flatMap(([key, field]) =>
          typeof field === "string" || field === null ? [[key, field]] : [],
        ),
      )
    : undefined;
  return {
    id:
      typeof value.id === "string" && value.id
        ? value.id
        : `task-${Date.now()}-${fallbackIndex}`,
    title: title.slice(0, 180),
    description:
      typeof value.description === "string"
        ? value.description.slice(0, 5000)
        : "",
    note:
      typeof value.note === "string" && value.note.trim()
        ? value.note.trim().slice(0, 1000)
        : undefined,
    taskSize: validTaskSizes.has(value.taskSize as TaskSize)
      ? (value.taskSize as TaskSize)
      : "medium",
    durationHours:
      typeof value.durationHours === "number" &&
      Number.isFinite(value.durationHours) &&
      value.durationHours > 0
        ? Math.min(value.durationHours, 10000)
        : undefined,
    level: validLevels.has(value.level as TaskLevel)
      ? (value.level as TaskLevel)
      : "medium",
    checklist: Array.isArray(value.checklist)
      ? value.checklist
          .filter(
            (item): item is Record<string, unknown> =>
              isRecord(item) &&
              typeof item.text === "string" &&
              item.text.trim().length > 0,
          )
          .slice(0, 50)
          .map((item, index) => ({
            id:
              typeof item.id === "string" && item.id
                ? item.id
                : `check-${Date.now()}-${index}`,
            text: String(item.text).trim().slice(0, 300),
            done: item.done === true,
          }))
      : [],
    releaseTracking: (() => {
      const raw = isRecord(value.releaseTracking) ? value.releaseTracking : {};
      const qaChecks = Array.isArray(raw.qaChecks)
        ? raw.qaChecks
            .slice(0, 50)
            .flatMap((candidate, index) => {
              if (
                !isRecord(candidate) ||
                typeof candidate.question !== "string" ||
                !candidate.question.trim()
              ) return [];
              const item = candidate;
              return [{
              id:
                typeof item.id === "string" && item.id
                  ? item.id
                  : `qa-${Date.now()}-${index}`,
              question: (item.question as string).trim().slice(0, 300),
              confirmed: item.confirmed === true,
              confirmedBy:
                item.confirmed === true && typeof item.confirmedBy === "string"
                  ? item.confirmedBy.slice(0, 60)
                  : undefined,
              confirmedAt:
                item.confirmed === true && validDate(item.confirmedAt)
                  ? item.confirmedAt
                  : undefined,
              }];
            })
        : [];
      return {
        qaChecks,
        releaseNote:
          typeof raw.releaseNote === "string"
            ? raw.releaseNote.trim().slice(0, 5000) || undefined
            : undefined,
        releasedAt: validDate(raw.releasedAt) ? raw.releasedAt : undefined,
        releasedBy:
          typeof raw.releasedBy === "string"
            ? raw.releasedBy.slice(0, 60)
            : undefined,
      };
    })(),
    comments: Array.isArray(value.comments)
      ? value.comments
          .filter(
            (item): item is Record<string, unknown> =>
              isRecord(item) &&
              typeof item.content === "string" &&
              item.content.trim().length > 0 &&
              typeof item.author === "string",
          )
          .slice(-100)
          .map((item, index) => ({
            id:
              typeof item.id === "string" && item.id
                ? item.id
                : `comment-${Date.now()}-${index}`,
            content: String(item.content).trim().slice(0, 1000),
            author: String(item.author).trim().slice(0, 60) || "Bạn",
            createdAt: validDate(item.createdAt)
              ? item.createdAt
              : new Date().toISOString(),
          }))
      : [],
    archivedAt: validDate(value.archivedAt) ? value.archivedAt : undefined,
    snoozedUntil: validDate(value.snoozedUntil)
      ? value.snoozedUntil
      : undefined,
    priority: validPriorities.has(value.priority as Priority)
      ? (value.priority as Priority)
      : "medium",
    status: normalizeStatus(value.status),
    memberIds: Array.isArray(value.memberIds)
      ? value.memberIds.filter(
          (memberId): memberId is string =>
            typeof memberId === "string" && memberIds.has(memberId),
        )
      : [],
    receivedAt: validDate(value.receivedAt) ? value.receivedAt : undefined,
    startAt: validDate(value.startAt) ? value.startAt : undefined,
    deadline,
    devup: validDate(value.devup) ? value.devup : undefined,
    staging: validDate(value.staging) ? value.staging : undefined,
    release: validDate(value.release) ? value.release : undefined,
    links: normalizeLinks(value.links),
    createdAt: validDate(value.createdAt)
      ? value.createdAt
      : new Date().toISOString(),
    updatedAt: validDate(value.updatedAt)
      ? value.updatedAt
      : new Date().toISOString(),
    actualTimeHours:
      typeof value.actualTimeHours === "number" &&
      Number.isFinite(value.actualTimeHours) &&
      value.actualTimeHours >= 0
        ? value.actualTimeHours
        : undefined,
    actualTimeRaw:
      typeof value.actualTimeRaw === "string"
        ? value.actualTimeRaw.slice(0, 120)
        : undefined,
    sourceNote:
      typeof value.sourceNote === "string"
        ? value.sourceNote.slice(0, 5000)
        : undefined,
    sourceReferences: Array.isArray(value.sourceReferences)
      ? value.sourceReferences
          .filter(
            (item): item is Record<string, unknown> =>
              isRecord(item) &&
              typeof item.label === "string" &&
              typeof item.value === "string",
          )
          .slice(0, 50)
          .map((item) => ({
            label: String(item.label).slice(0, 80),
            value: String(item.value).slice(0, 1000),
          }))
      : undefined,
    source:
      source?.system === "google_sheets" &&
      typeof source.spreadsheetId === "string" &&
      typeof source.sheetId === "number" &&
      typeof source.externalId === "string"
        ? {
            system: "google_sheets" as const,
            spreadsheetId: source.spreadsheetId.slice(0, 200),
            sheetId: source.sheetId,
            externalId: source.externalId.slice(0, 300),
            rowNumber:
              typeof source.rowNumber === "number"
                ? source.rowNumber
                : undefined,
            sourceHash:
              typeof source.sourceHash === "string"
                ? source.sourceHash
                : undefined,
            syncedAt: validDate(source.syncedAt) ? source.syncedAt : undefined,
            rawStatus:
              typeof source.rawStatus === "string"
                ? source.rawStatus.slice(0, 120)
                : undefined,
            rawPriority:
              typeof source.rawPriority === "string"
                ? source.rawPriority.slice(0, 120)
                : undefined,
            rawTaskType:
              typeof source.rawTaskType === "string"
                ? source.rawTaskType.slice(0, 120)
                : undefined,
            sourceFields,
            mappingVersion: 1 as const,
            identityConfidence:
              source.identityConfidence === "low" ? "low" : "high",
          }
        : undefined,
  };
}

function normalizeSettings(value: unknown): AppData["settings"] {
  const source = isRecord(value) ? value : {};
  const reminderSource = isRecord(source.reminders) ? source.reminders : {};
  const reminders = Object.fromEntries(
    Object.entries(DEFAULT_SETTINGS.reminders).map(([key, fallback]) => {
      const raw = isRecord(reminderSource[key]) ? reminderSource[key] : {};
      const amount = typeof raw.amount === "number" ? raw.amount : NaN;
      return [
        key,
        {
          enabled:
            typeof raw.enabled === "boolean" ? raw.enabled : fallback.enabled,
          amount:
            Number.isFinite(amount) && amount >= 0 && amount <= 365
              ? amount
              : fallback.amount,
          unit:
            raw.unit === "hours" || raw.unit === "days"
              ? raw.unit
              : fallback.unit,
        },
      ];
    }),
  ) as AppData["settings"]["reminders"];
  const displayName =
    typeof source.displayName === "string" && source.displayName.trim()
      ? source.displayName.trim().slice(0, 60)
      : DEFAULT_SETTINGS.displayName;
  const pageSize =
    typeof source.pageSize === "number" &&
    [3, 5, 8, 10, 20, 50].includes(source.pageSize)
      ? source.pageSize
      : DEFAULT_SETTINGS.pageSize;
  return {
    timezone: validTimezone(source.timezone)
      ? source.timezone
      : DEFAULT_SETTINGS.timezone,
    displayName,
    reminders,
    pageSize,
    backupEnabled:
      typeof source.backupEnabled === "boolean"
        ? source.backupEnabled
        : DEFAULT_SETTINGS.backupEnabled,
    theme: validThemes.has(source.theme as AppData["settings"]["theme"])
      ? (source.theme as AppData["settings"]["theme"])
      : DEFAULT_SETTINGS.theme,
    sheetSync: {
      endpointUrl:
        isRecord(source.sheetSync) &&
        typeof source.sheetSync.endpointUrl === "string"
          ? source.sheetSync.endpointUrl.slice(0, 1000)
          : DEFAULT_SETTINGS.sheetSync.endpointUrl,
      accessToken:
        isRecord(source.sheetSync) &&
        typeof source.sheetSync.accessToken === "string"
          ? source.sheetSync.accessToken.slice(0, 1000)
          : undefined,
      autoSyncOnOptionsOpen:
        isRecord(source.sheetSync) &&
        typeof source.sheetSync.autoSyncOnOptionsOpen === "boolean"
          ? source.sheetSync.autoSyncOnOptionsOpen
          : DEFAULT_SETTINGS.sheetSync.autoSyncOnOptionsOpen,
      cooldownMinutes:
        isRecord(source.sheetSync) &&
        typeof source.sheetSync.cooldownMinutes === "number" &&
        source.sheetSync.cooldownMinutes >= 5 &&
        source.sheetSync.cooldownMinutes <= 1440
          ? source.sheetSync.cooldownMinutes
          : DEFAULT_SETTINGS.sheetSync.cooldownMinutes,
      lastRun:
        isRecord(source.sheetSync) && isRecord(source.sheetSync.lastRun)
          ? (source.sheetSync
              .lastRun as unknown as AppData["settings"]["sheetSync"]["lastRun"])
          : undefined,
    },
  };
}

export function normalizeAppData(value: unknown): AppData {
  const source = isRecord(value) ? value : {};
  const members = Array.isArray(source.members)
    ? source.members
        .map((member, index) => normalizeMember(member, index))
        .filter((member): member is Member => !!member)
    : [];
  const seenMemberIds = new Set<string>();
  const uniqueMembers = members.filter((member) => {
    if (seenMemberIds.has(member.id)) return false;
    seenMemberIds.add(member.id);
    return true;
  });
  const memberIds = new Set(uniqueMembers.map((member) => member.id));
  const tasks = Array.isArray(source.tasks)
    ? source.tasks
        .map((task, index) => normalizeTask(task, memberIds, index))
        .filter((task): task is Task => !!task)
    : [];
  const seenTaskIds = new Set<string>();
  const uniqueTasks = tasks.filter((task) => {
    if (seenTaskIds.has(task.id)) return false;
    seenTaskIds.add(task.id);
    return true;
  });
  return {
    schemaVersion: 1,
    tasks: uniqueTasks,
    members: uniqueMembers,
    settings: normalizeSettings(source.settings),
    updatedAt: validDate(source.updatedAt)
      ? source.updatedAt
      : new Date().toISOString(),
  };
}

async function readRawData(): Promise<unknown> {
  if (isExtension) {
    const result = await chrome.storage.local.get([
      DATA_KEY,
      TASKS_KEY,
      MEMBERS_KEY,
      SETTINGS_KEY,
      META_KEY,
    ]);
    if (
      result[TASKS_KEY] !== undefined ||
      result[MEMBERS_KEY] !== undefined ||
      result[SETTINGS_KEY] !== undefined
    ) {
      const legacy = isRecord(result[DATA_KEY]) ? result[DATA_KEY] : {};
      const meta = isRecord(result[META_KEY]) ? result[META_KEY] : {};
      return {
        ...legacy,
        tasks: result[TASKS_KEY] ?? legacy.tasks,
        members: result[MEMBERS_KEY] ?? legacy.members,
        settings: result[SETTINGS_KEY] ?? legacy.settings,
        updatedAt: meta.updatedAt ?? legacy.updatedAt,
      };
    }
    return result[DATA_KEY];
  }
  try {
    const raw = localStorage.getItem(DATA_KEY);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

export async function loadData(): Promise<AppData> {
  const saved = await readRawData();
  return saved ? normalizeAppData(saved) : structuredClone(EMPTY_DATA);
}

function mergeConcurrentChanges(
  latest: AppData,
  next: AppData,
  base?: AppData,
): AppData {
  if (!base || latest.updatedAt === base.updatedAt) return next;
  const merged = { ...latest };
  if (JSON.stringify(next.tasks) !== JSON.stringify(base.tasks))
    merged.tasks = next.tasks;
  if (JSON.stringify(next.members) !== JSON.stringify(base.members))
    merged.members = next.members;
  if (JSON.stringify(next.settings) !== JSON.stringify(base.settings))
    merged.settings = next.settings;
  return merged;
}

export function saveData(data: AppData, base?: AppData): Promise<void> {
  const job = writeQueue.then(async () => {
    const latest = await loadData();
    const next = normalizeAppData({
      ...mergeConcurrentChanges(latest, data, base),
      updatedAt: new Date().toISOString(),
    });
    if (isExtension) {
      const payload: Record<string, unknown> = {
        [DATA_KEY]: next,
        [META_KEY]: { schemaVersion: 1, updatedAt: next.updatedAt },
      };
      if (!base || JSON.stringify(next.tasks) !== JSON.stringify(base.tasks))
        payload[TASKS_KEY] = next.tasks;
      if (
        !base ||
        JSON.stringify(next.members) !== JSON.stringify(base.members)
      )
        payload[MEMBERS_KEY] = next.members;
      if (
        !base ||
        JSON.stringify(next.settings) !== JSON.stringify(base.settings)
      )
        payload[SETTINGS_KEY] = next.settings;
      await chrome.storage.local.set(payload);
    } else localStorage.setItem(DATA_KEY, JSON.stringify(next));
    if (isExtension)
      void chrome.runtime
        .sendMessage({ type: "DATA_CHANGED" })
        .catch(() => undefined);
  });
  writeQueue = job.catch(() => undefined);
  return job;
}

export async function readBackups(): Promise<BackupSnapshot[]> {
  let raw: unknown;
  if (isExtension)
    raw = (await chrome.storage.local.get(BACKUP_KEY))[BACKUP_KEY];
  else {
    try {
      raw = JSON.parse(localStorage.getItem(BACKUP_KEY) ?? "[]");
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (snapshot): snapshot is BackupSnapshot =>
        isRecord(snapshot) && validDate(snapshot.date) && !!snapshot.data,
    )
    .map((snapshot) => ({
      date: snapshot.date,
      data: normalizeAppData(snapshot.data),
    }))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 10);
}

export async function saveBackupSnapshot(data: AppData): Promise<void> {
  const current = await readBackups();
  const snapshot = {
    date: new Date().toISOString(),
    data: structuredClone(data),
  };
  const next = [
    snapshot,
    ...current.filter((item) => item.date !== snapshot.date),
  ].slice(0, 10);
  if (isExtension) await chrome.storage.local.set({ [BACKUP_KEY]: next });
  else localStorage.setItem(BACKUP_KEY, JSON.stringify(next));
}
