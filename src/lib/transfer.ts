import {
  AppData,
  DEFAULT_SETTINGS,
  EMPTY_DATA,
  Member,
  normalizeStatus,
  Priority,
  TaskLevel,
  TaskSize,
  Task,
} from "./types";
import { normalizeAppData } from "./storage";
import { isSafeHttpUrl } from "./format";
const validPriorities = new Set<Priority>(["low", "medium", "high", "urgent"]);
const validLevels = new Set<TaskLevel>(["easy", "medium", "hard", "expert"]);
const validTaskSizes = new Set<TaskSize>(["small", "medium", "large"]);
const linkKeys = new Set(["pr", "spec", "design", "bug", "testcase"]);
function normalizeLinks(value: unknown): Task["links"] {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([key, url]) =>
        linkKeys.has(key) && typeof url === "string" && isSafeHttpUrl(url),
    ),
  ) as Task["links"];
}
export interface ImportReport {
  data: AppData;
  importedTasks: number;
  importedMembers: number;
  skipped: number;
  warnings: string[];
}
export function parseImport(
  raw: string,
  current: AppData,
  mode: "merge" | "replace",
): ImportReport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("File JSON không hợp lệ hoặc bị lỗi cú pháp.");
  }
  const source = Array.isArray(parsed)
    ? { tasks: parsed, members: [] }
    : (parsed as { tasks?: unknown; members?: unknown; settings?: unknown });
  if (!source || !Array.isArray(source.tasks))
    throw new Error("Không tìm thấy danh sách tasks trong file.");
  const base =
    mode === "replace" ? structuredClone(EMPTY_DATA) : structuredClone(current);
  const members = Array.isArray(source.members)
    ? (source.members as Member[])
    : [];
  const knownMembers = new Set(base.members.map((m) => m.id));
  let importedMembers = 0;
  for (const m of members)
    if (
      m &&
      typeof m.id === "string" &&
      typeof m.name === "string" &&
      m.name.trim() &&
      !knownMembers.has(m.id)
    ) {
      base.members.push({
        ...m,
        name: m.name.trim(),
        color: typeof m.color === "string" ? m.color : "#6778e8",
        status: m.status === "inactive" ? "inactive" : "active",
        createdAt:
          typeof m.createdAt === "string"
            ? m.createdAt
            : new Date().toISOString(),
      });
      knownMembers.add(m.id);
      importedMembers++;
    }
  const ids = new Set(base.tasks.map((t) => t.id));
  const warnings: string[] = [];
  let importedTasks = 0,
    skipped = 0;
  for (let i = 0; i < source.tasks.length; i++) {
    const row = source.tasks[i] as Partial<Task>;
    if (
      !row ||
      typeof row.title !== "string" ||
      !row.title.trim() ||
      (row.deadline !== undefined &&
        row.deadline !== "" &&
        (typeof row.deadline !== "string" ||
          Number.isNaN(Date.parse(row.deadline))))
    ) {
      skipped++;
      warnings.push(`Dòng ${i + 1}: thiếu tiêu đề hoặc deadline không hợp lệ.`);
      continue;
    }
    const id =
      typeof row.id === "string" && !ids.has(row.id)
        ? row.id
        : crypto.randomUUID();
    if (typeof row.id === "string" && ids.has(row.id))
      warnings.push(`Dòng ${i + 1}: ID trùng, đã tạo ID mới.`);
    const status = normalizeStatus(row.status);
    const priority = validPriorities.has(row.priority as Priority)
      ? (row.priority as Priority)
      : "medium";
    const level = validLevels.has(row.level as TaskLevel)
      ? (row.level as TaskLevel)
      : "medium";
    base.tasks.push({
      id,
      title: row.title.trim(),
      description: typeof row.description === "string" ? row.description : "",
      note:
        typeof row.note === "string" && row.note.trim()
          ? row.note.trim()
          : undefined,
      taskSize: validTaskSizes.has(row.taskSize as TaskSize)
        ? (row.taskSize as TaskSize)
        : "medium",
      durationHours:
        typeof row.durationHours === "number" &&
        Number.isFinite(row.durationHours) &&
        row.durationHours > 0
          ? Math.min(row.durationHours, 10000)
          : undefined,
      priority,
      level,
      checklist: Array.isArray(row.checklist) ? row.checklist : [],
      comments: Array.isArray(row.comments) ? row.comments : [],
      releaseTracking: row.releaseTracking ?? { qaChecks: [] },
      archivedAt:
        typeof row.archivedAt === "string" ? row.archivedAt : undefined,
      snoozedUntil:
        typeof row.snoozedUntil === "string" ? row.snoozedUntil : undefined,
      status,
      memberIds: Array.isArray(row.memberIds)
        ? row.memberIds.filter(
            (v): v is string => typeof v === "string" && knownMembers.has(v),
          )
        : [],
      receivedAt:
        typeof row.receivedAt === "string" ? row.receivedAt : undefined,
      startAt: typeof row.startAt === "string" ? row.startAt : undefined,
      deadline: row.deadline || undefined,
      devup: typeof row.devup === "string" ? row.devup : undefined,
      staging: typeof row.staging === "string" ? row.staging : undefined,
      release: typeof row.release === "string" ? row.release : undefined,
      actualTimeHours:
        typeof row.actualTimeHours === "number"
          ? row.actualTimeHours
          : undefined,
      actualTimeRaw:
        typeof row.actualTimeRaw === "string" ? row.actualTimeRaw : undefined,
      sourceNote:
        typeof row.sourceNote === "string" ? row.sourceNote : undefined,
      sourceReferences: Array.isArray(row.sourceReferences)
        ? row.sourceReferences
        : undefined,
      source: row.source,
      links: normalizeLinks(row.links),
      createdAt:
        typeof row.createdAt === "string"
          ? row.createdAt
          : new Date().toISOString(),
      updatedAt:
        typeof row.updatedAt === "string"
          ? row.updatedAt
          : new Date().toISOString(),
    });
    ids.add(id);
    importedTasks++;
  }
  if (source.settings && typeof source.settings === "object") {
    const settings = source.settings as Partial<AppData["settings"]>;
    base.settings = {
      ...DEFAULT_SETTINGS,
      ...settings,
      displayName:
        typeof settings.displayName === "string" && settings.displayName.trim()
          ? settings.displayName.trim().slice(0, 60)
          : DEFAULT_SETTINGS.displayName,
    };
  }
  return {
    data: normalizeAppData(base),
    importedTasks,
    importedMembers,
    skipped,
    warnings,
  };
}
export function toCsv(data: AppData): string {
  const quote = (value: unknown) =>
    `"${String(value ?? "").replaceAll('"', '""')}"`;
  const rows = [
    [
      "id",
      "title",
      "description",
      "note",
      "taskSize",
      "durationHours",
      "status",
      "priority",
      "level",
      "members",
      "receivedAt",
      "startAt",
      "deadline",
      "devup",
      "staging",
      "release",
      "pr",
      "spec",
      "design",
      "bug",
      "testcase",
      "releaseNote",
      "qaChecks",
      "releaseReady",
      "releasedAt",
      "releasedBy",
    ],
    ...data.tasks.map((t) => [
      t.id,
      t.title,
      t.description,
      t.note,
      t.taskSize,
      t.durationHours,
      t.status,
      t.priority,
      t.level,
      t.memberIds
        .map((id) => data.members.find((m) => m.id === id)?.name ?? id)
        .join("; "),
      t.receivedAt,
      t.startAt,
      t.deadline,
      t.devup,
      t.staging,
      t.release,
      t.links.pr,
      t.links.spec,
      t.links.design,
      t.links.bug,
      t.links.testcase,
      t.releaseTracking.releaseNote,
      t.releaseTracking.qaChecks
        .map((check) => `${check.confirmed ? "[x]" : "[ ]"} ${check.question}`)
        .join(" | "),
      t.status === "done" &&
        t.releaseTracking.releaseNote?.trim() &&
        t.releaseTracking.qaChecks.every((check) => check.confirmed)
        ? "yes"
        : "no",
      t.releaseTracking.releasedAt,
      t.releaseTracking.releasedBy,
    ]),
  ];
  return "\ufeff" + rows.map((row) => row.map(quote).join(",")).join("\r\n");
}
