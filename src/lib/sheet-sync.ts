import { fromDateTimeInput, isSafeHttpUrl, uid } from "./format";
import {
  AppData,
  Member,
  Priority,
  Status,
  Task,
  TaskSource,
  TaskSize,
} from "./types";

export interface SheetRecordValues {
  stt?: string | number | null;
  receivedDate?: string | number | null;
  pjBacklog?: string | null;
  pjBacklogLink?: string | null;
  specJp?: string | null;
  qaFixRequestJp?: string | null;
  sourceReviewJp?: string | null;
  releaseTarget?: string | number | null;
  taskNameVi?: string | null;
  design?: string | null;
  internalQa?: string | null;
  testCase?: string | null;
  releaseDocument?: string | null;
  priority?: string | null;
  status?: string | null;
  scheduleStart?: string | number | null;
  devUpEstimate?: string | number | null;
  note?: string | null;
  picDev?: string | null;
  taskType?: string | null;
  actualTime?: string | number | null;
  [key: string]: string | number | null | undefined;
}
export interface SheetSyncRecord {
  rowNumber: number;
  values: SheetRecordValues;
}
export interface SheetSyncResponse {
  schemaVersion: 1;
  source: {
    provider: "google-sheets";
    spreadsheetId: string;
    sheetId: number;
    sheetName: string;
    timeZone: string;
  };
  generatedAt: string;
  records: SheetSyncRecord[];
  warnings?: string[];
}
export interface SheetSyncWarning {
  rowNumber?: number;
  message: string;
}
export interface SheetSyncChange {
  externalId: string;
  action: "create" | "update" | "unchanged";
  title: string;
  warnings: string[];
}
export interface SheetSyncPlan {
  data: AppData;
  changes: SheetSyncChange[];
  warnings: SheetSyncWarning[];
  skipped: number;
  conflicts: number;
}

const statusMap: Record<string, Status> = {
  translating: "in_progress",
  estimating: "todo",
  "in progress": "in_progress",
  "dev up - request sr": "dev_up",
  "fix sr": "fix_sr",
  qa: "review",
  "fix request": "fix_bug",
  "stg-release": "staging_up",
  "stg - release": "staging_up",
  "waiting action plan": "todo",
  "jp confirm": "devup_review",
  pending: "todo",
  done: "done",
};
const priorityMap: Record<string, Priority> = {
  low: "low",
  medium: "medium",
  high: "high",
};
const sizeMap: Record<string, TaskSize> = {
  small: "small",
  middle: "medium",
  big: "large",
};
const text = (value: unknown) => (value == null ? "" : String(value).trim());
const key = (value: string) =>
  value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const ticketPattern = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)?-\d+\b/g;
const urlPattern = /https?:\/\/[^\s)]+/gi;
function firstSafeUrl(value: unknown) {
  return text(value)
    .match(urlPattern)
    ?.find((url) => isSafeHttpUrl(url));
}

function hash(value: string) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) {
    result ^= value.charCodeAt(i);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(16);
}
function parseDate(value: unknown, timezone: string) {
  const raw = text(value);
  if (!raw || /^(chưa xác định|không|all)$/i.test(raw)) return undefined;
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(raw);
  const usMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (match)
    return fromDateTimeInput(
      `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}T12:00`,
      timezone,
    );
  if (usMatch)
    return fromDateTimeInput(
      `${usMatch[3]}-${usMatch[1].padStart(2, "0")}-${usMatch[2].padStart(2, "0")}T12:00`,
      timezone,
    );
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Number(raw) * 86400000);
    return fromDateTimeInput(
      `${date.toISOString().slice(0, 10)}T12:00`,
      timezone,
    );
  }
  return Number.isNaN(Date.parse(raw))
    ? undefined
    : new Date(raw).toISOString();
}
function splitNames(value: string) {
  return value
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}
function parseTaskName(value: string, fallback: string) {
  const clean = value || fallback;
  const withoutUrls = clean.replace(urlPattern, "").trim();
  return {
    title: (withoutUrls.split("\n")[0] || fallback).slice(0, 180),
    description: clean.slice(0, 5000),
  };
}
function references(values: SheetRecordValues) {
  return (
    [
      ["Spec JP", values.specJp],
      ["QA/Fix request JP", values.qaFixRequestJp],
      ["Source review JP", values.sourceReviewJp],
      ["Design", values.design],
      ["QA nội bộ", values.internalQa],
      ["Test case", values.testCase],
      ["Release document", values.releaseDocument],
    ] as [string, unknown][]
  )
    .map(([label, value]) => ({ label, value: text(value) }))
    .filter((item) => item.value && !/^không$/i.test(item.value));
}
function sheetComments(current: Task | undefined, note: string, now: string) {
  const comments = [...(current?.comments ?? [])];
  if (!note) return comments;
  const index = comments.findIndex(
    (comment) => comment.author === "Google Sheet",
  );
  const comment = {
    id: index >= 0 ? comments[index].id : uid(),
    content: note,
    author: "Google Sheet",
    createdAt: now,
  };
  if (index >= 0) comments[index] = comment;
  else comments.push(comment);
  return comments;
}
function sourceFields(values: SheetRecordValues) {
  return Object.fromEntries(
    Object.entries(values).map(([field, value]) => [
      field,
      value == null ? null : String(value),
    ]),
  );
}
function identity(
  source: SheetSyncResponse["source"],
  values: SheetRecordValues,
) {
  const tickets =
    `${text(values.pjBacklog)} ${text(values.taskNameVi)}`.match(
      ticketPattern,
    ) ?? [];
  const ticket = tickets[0];
  if (ticket)
    return {
      id: `gs:${source.spreadsheetId}:${source.sheetId}:${ticket}`,
      confidence: "high" as const,
      duplicate: tickets.length > 1,
    };
  const fallback = `${key(text(values.pjBacklog) || text(values.taskNameVi))}|${text(values.receivedDate)}`;
  return {
    id: `gs:${source.spreadsheetId}:${source.sheetId}:row:${hash(fallback)}`,
    confidence: "low" as const,
    duplicate: false,
  };
}
function mapRecord(
  record: SheetSyncRecord,
  response: SheetSyncResponse,
  current?: Task,
  members: Member[] = [],
) {
  const values = record.values;
  const backlog = text(values.pjBacklog);
  const taskName = text(values.taskNameVi);
  if (!backlog && !taskName)
    return {
      task: undefined,
      warnings: ["Thiếu PJ backlog và Task name."],
      externalId: "",
    };
  const sourceId = identity(response.source, values);
  const warnings: string[] = [];
  if (sourceId.duplicate)
    warnings.push("Có nhiều ticket key; dùng ticket đầu tiên làm identity.");
  const parsedName = parseTaskName(taskName, backlog);
  const rawStatus = text(values.status);
  const status = rawStatus
    ? statusMap[key(rawStatus)]
    : (current?.status ?? "todo");
  if (rawStatus && !statusMap[key(rawStatus)])
    warnings.push(`Status chưa có mapping: ${rawStatus}.`);
  const rawPriority = text(values.priority);
  const priority =
    priorityMap[key(rawPriority)] ?? current?.priority ?? "medium";
  if (rawPriority && !priorityMap[key(rawPriority)])
    warnings.push(`Priority chưa có mapping: ${rawPriority}.`);
  const rawSize = text(values.taskType);
  const taskSize = sizeMap[key(rawSize)] ?? current?.taskSize ?? "medium";
  const rawPic = text(values.picDev);
  const allActiveMembers = /^all$/i.test(rawPic);
  const picNames = allActiveMembers ? [] : splitNames(rawPic);
  const memberMap = new Map(
    members.map((member) => [key(member.name), member]),
  );
  const missingNames = picNames.filter((name) => !memberMap.has(key(name)));
  const memberIds = allActiveMembers
    ? members
        .filter((member) => member.status !== "inactive")
        .map((member) => member.id)
    : picNames.map((name) => {
        const found = memberMap.get(key(name));
        if (found) return found.id;
        const placeholder: Member = {
          id: uid(),
          name,
          color: "#6778e8",
          status: "active",
          createdAt: new Date().toISOString(),
        };
        members.push(placeholder);
        memberMap.set(key(name), placeholder);
        return placeholder.id;
      });
  if (missingNames.length)
    warnings.push(`Đã tạo placeholder member: ${missingNames.join(", ")}.`);
  const receivedAt = parseDate(values.receivedDate, response.source.timeZone);
  const startAt = parseDate(values.scheduleStart, response.source.timeZone);
  const devup = parseDate(values.devUpEstimate, response.source.timeZone);
  const release = parseDate(values.releaseTarget, response.source.timeZone);
  const actualTimeRaw = text(values.actualTime);
  const actualMatch = /^(\d+(?:\.\d+)?)\s*h?$/i.exec(actualTimeRaw);
  const actualTimeHours = actualMatch
    ? Number(actualMatch[1])
    : current?.actualTimeHours;
  if (actualTimeRaw && !actualMatch)
    warnings.push(`Actual time không đọc được: ${actualTimeRaw}.`);
  const specUrl =
    firstSafeUrl(values.pjBacklogLink) ?? firstSafeUrl(values.pjBacklog);
  const now = new Date().toISOString();
  const sourceNote = text(values.note) || current?.sourceNote || "";
  const source: TaskSource = {
    system: "google_sheets",
    spreadsheetId: response.source.spreadsheetId,
    sheetId: response.source.sheetId,
    externalId: sourceId.id,
    rowNumber: record.rowNumber,
    sourceHash: hash(JSON.stringify(values)),
    syncedAt: now,
    rawStatus,
    rawPriority,
    rawTaskType: rawSize,
    sourceFields: sourceFields(values),
    mappingVersion: 1,
    identityConfidence: sourceId.confidence,
  };
  const task: Task = {
    ...(current ?? {
      id: uid(),
      checklist: [],
      comments: [],
      releaseTracking: { qaChecks: [] },
      level: "medium",
      createdAt: now,
      updatedAt: now,
      links: {},
    }),
    title: parsedName.title,
    description: parsedName.description,
    priority,
    status: statusMap[key(rawStatus)] ?? status,
    taskSize,
    memberIds: rawPic ? memberIds : (current?.memberIds ?? []),
    receivedAt: receivedAt ?? current?.receivedAt,
    startAt: startAt ?? current?.startAt,
    devup: devup ?? current?.devup,
    release: release ?? current?.release,
    actualTimeHours,
    actualTimeRaw: actualTimeRaw || current?.actualTimeRaw,
    comments: sheetComments(current, sourceNote, now),
    sourceNote: sourceNote || undefined,
    sourceReferences: references(values),
    links: specUrl
      ? { ...(current?.links ?? {}), spec: specUrl }
      : (current?.links ?? {}),
    source,
    updatedAt: now,
  };
  return { task, warnings, externalId: sourceId.id };
}

export function validateSheetSyncResponse(value: unknown): SheetSyncResponse {
  if (!value || typeof value !== "object")
    throw new Error("Sheet response không phải JSON object.");
  const response = value as Partial<SheetSyncResponse>;
  if (
    response.schemaVersion !== 1 ||
    response.source?.provider !== "google-sheets" ||
    !Array.isArray(response.records)
  )
    throw new Error("Sheet response sai schemaVersion/source/records.");
  if (
    !response.source.spreadsheetId ||
    typeof response.source.sheetId !== "number" ||
    !response.source.timeZone
  )
    throw new Error("Sheet source thiếu metadata bắt buộc.");
  if (
    !response.generatedAt ||
    Number.isNaN(Date.parse(response.generatedAt)) ||
    response.records.length > 5000
  )
    throw new Error(
      "Sheet response thiếu generatedAt hoặc vượt giới hạn records.",
    );
  if (
    response.records.some(
      (record) =>
        !record ||
        typeof record.rowNumber !== "number" ||
        !record.values ||
        typeof record.values !== "object" ||
        Array.isArray(record.values),
    )
  )
    throw new Error("Sheet response có record không hợp lệ.");
  return response as SheetSyncResponse;
}
export function buildSheetSyncPlan(
  current: AppData,
  rawResponse: unknown,
): SheetSyncPlan {
  const response = validateSheetSyncResponse(rawResponse);
  const existing = new Map(
    current.tasks
      .filter((task) => task.source?.externalId)
      .map((task) => [task.source!.externalId, task]),
  );
  const seen = new Set<string>();
  const data = structuredClone(current);
  const changes: SheetSyncChange[] = [];
  const warnings: SheetSyncWarning[] = (response.warnings ?? []).map(
    (message) => ({ message }),
  );
  let skipped = 0,
    conflicts = 0;
  for (const record of response.records) {
    const mapped = mapRecord(record, response, undefined, data.members);
    if (!mapped.task) {
      skipped++;
      warnings.push({
        rowNumber: record.rowNumber,
        message: mapped.warnings[0],
      });
      continue;
    }
    if (seen.has(mapped.externalId)) {
      conflicts++;
      warnings.push({
        rowNumber: record.rowNumber,
        message: "Trùng externalId trong cùng snapshot; bỏ qua row.",
      });
      continue;
    }
    seen.add(mapped.externalId);
    const previous = existing.get(mapped.externalId);
    const remapped = mapRecord(record, response, previous, data.members);
    if (!remapped.task) continue;
    warnings.push(
      ...[...mapped.warnings, ...remapped.warnings].map((message) => ({
        rowNumber: record.rowNumber,
        message,
      })),
    );
    const index = data.tasks.findIndex((task) => task.id === previous?.id);
    if (index >= 0) data.tasks[index] = remapped.task;
    else data.tasks.unshift(remapped.task);
    changes.push({
      externalId: mapped.externalId,
      action: previous
        ? JSON.stringify(previous) === JSON.stringify(remapped.task)
          ? "unchanged"
          : "update"
        : "create",
      title: remapped.task.title,
      warnings: remapped.warnings,
    });
  }
  return { data, changes, warnings, skipped, conflicts };
}
export async function fetchSheetSync(
  endpointUrl: string,
  accessToken?: string,
) {
  if (!isSafeHttpUrl(endpointUrl))
    throw new Error("Endpoint phải là http/https URL hợp lệ.");
  const url = new URL(endpointUrl);
  if (accessToken) url.searchParams.set("token", accessToken);
  const response = await fetch(url.toString());
  const body = await response.text();
  if (!response.ok)
    throw new Error(
      `Sheet endpoint trả về HTTP ${response.status} (${response.url}). ${body.slice(0, 180)}`,
    );
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new Error(
      `Sheet endpoint không trả JSON (${response.url}). Có thể Web app đang yêu cầu Google login hoặc deployment chưa để Anyone. Response: ${body.slice(0, 180)}`,
    );
  }
  return validateSheetSyncResponse(raw);
}
