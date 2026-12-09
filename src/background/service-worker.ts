import {
  AppData,
  DEFAULT_SETTINGS,
  MILESTONES,
  ReminderRule,
  Task,
} from "../lib/types";
import { normalizeAppData } from "../lib/storage";
import { nextSnoozeAt } from "../lib/reminder";
import { getTaskSchedule } from "../lib/format";
import { fetchSheetSync } from "../lib/sheet-sync";
const DATA_KEY = "taskboard_data_v1";
const TASKS_KEY = "taskboard_tasks_v1";
const MEMBERS_KEY = "taskboard_members_v1";
const SETTINGS_KEY = "taskboard_settings_v1";
const BACKUP_KEY = "taskboard_daily_backups_v1";
const BACKUP_ALARM = "taskboard_daily_backup";
const REMINDER_ALARM = "taskboard_reminders";
let schedulePromise: Promise<void> | undefined;
const getData = async () => {
  try {
    const r = await chrome.storage.local.get([
      DATA_KEY,
      TASKS_KEY,
      MEMBERS_KEY,
      SETTINGS_KEY,
    ]);
    if (!r[DATA_KEY] && !r[TASKS_KEY] && !r[MEMBERS_KEY] && !r[SETTINGS_KEY])
      return undefined;
    return normalizeAppData({
      ...(r[DATA_KEY] ?? {}),
      tasks: r[TASKS_KEY] ?? r[DATA_KEY]?.tasks,
      members: r[MEMBERS_KEY] ?? r[DATA_KEY]?.members,
      settings: r[SETTINGS_KEY] ?? r[DATA_KEY]?.settings,
    });
  } catch {
    return undefined;
  }
};
function zonedDate(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}
async function runSchedule() {
  await chrome.alarms.clear(REMINDER_ALARM);
  const data = await getData();
  if (!data) return;
  const settings = {
    ...DEFAULT_SETTINGS,
    ...data.settings,
    reminders: { ...DEFAULT_SETTINGS.reminders, ...data.settings?.reminders },
  };
  const now = Date.now();
  let next = nextSnoozeAt(data.tasks, now);
  const dueKeys: string[] = [];
  const activeReminderKeys = new Set<string>();
  const candidates: {
    task: Task;
    milestone: (typeof MILESTONES)[number];
    rule: ReminderRule;
    due: number;
    reminder: number;
  }[] = [];
  for (const task of data.tasks.filter(
    (t) => t.status !== "done" && !t.archivedAt,
  )) {
    const activeMilestone = getTaskSchedule(task).activeMilestone;
    if (!activeMilestone) continue;
    const snoozedUntil = task.snoozedUntil
      ? new Date(task.snoozedUntil).getTime()
      : NaN;
    for (const milestone of MILESTONES.filter(
      (item) => item.id === activeMilestone,
    )) {
      const value = task[milestone.id as keyof Task];
      const rule = settings.reminders[milestone.id];
      if (typeof value !== "string" || !value || !rule?.enabled) continue;
      const due = new Date(value).getTime();
      if (Number.isNaN(due)) continue;
      const lead =
        rule.amount * (rule.unit === "days" ? 86_400_000 : 3_600_000);
      const reminder = due - lead;
      const reminderKey = `reminded:${task.id}:${milestone.id}:${reminder}`;
      if (due > now) activeReminderKeys.add(reminderKey);
      if (Number.isFinite(snoozedUntil) && snoozedUntil > now) continue;
      if (reminder > now) next = Math.min(next, reminder);
      if (reminder <= now && due > now) {
        candidates.push({ task, milestone, rule, due, reminder });
        dueKeys.push(reminderKey);
      }
    }
  }
  const notified = dueKeys.length
    ? await chrome.storage.local.get(dueKeys)
    : {};
  const notificationsToMark: Record<string, boolean> = {};
  for (const { task, milestone, rule, due, reminder } of candidates) {
    const notificationKey = `reminded:${task.id}:${milestone.id}:${reminder}`;
    if (!notified[notificationKey]) {
      await chrome.notifications.create(
        `${task.id}::${milestone.id}::${reminder}`,
        {
          type: "basic",
          iconUrl: "icons/icon128.png",
          title: `${milestone.label}: ${task.title}`,
          message: `${rule.amount} ${rule.unit === "days" ? "ngày" : "giờ"} nữa · đến hạn ${new Intl.DateTimeFormat("vi-VN", { timeZone: settings.timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(due))}`,
          priority: 2,
        },
      );
      notificationsToMark[notificationKey] = true;
    }
  }
  if (Object.keys(notificationsToMark).length)
    await chrome.storage.local.set(notificationsToMark);
  const stored = await chrome.storage.local.get(null);
  const staleReminderKeys = Object.keys(stored).filter(
    (key) => key.startsWith("reminded:") && !activeReminderKeys.has(key),
  );
  if (staleReminderKeys.length)
    await chrome.storage.local.remove(staleReminderKeys);
  if (next < Infinity)
    chrome.alarms.create(REMINDER_ALARM, { when: Math.max(next, now + 1000) });
}
function schedule() {
  if (!schedulePromise) {
    schedulePromise = runSchedule().finally(() => {
      schedulePromise = undefined;
    });
  }
  return schedulePromise;
}
async function dailyBackup() {
  const data = await getData();
  if (!data || data.settings?.backupEnabled === false) return;
  const date = zonedDate(
    new Date(),
    data.settings?.timezone ?? "Asia/Ho_Chi_Minh",
  );
  const backups =
    ((await chrome.storage.local.get(BACKUP_KEY))[BACKUP_KEY] as
      { date: string; data: AppData }[] | undefined) ?? [];
  if (backups[0]?.date === `${date.year}-${date.month}-${date.day}`) return;
  backups.unshift({ date: `${date.year}-${date.month}-${date.day}`, data });
  await chrome.storage.local.set({ [BACKUP_KEY]: backups.slice(0, 10) });
}
async function setupAlarms() {
  await chrome.alarms.create(BACKUP_ALARM, { periodInMinutes: 60 });
  const d = await getData();
  if (d?.settings?.backupEnabled !== false) await dailyBackup();
  await schedule();
}
chrome.runtime.onInstalled.addListener(() => {
  void setupAlarms();
});
chrome.runtime.onStartup.addListener(() => {
  void setupAlarms();
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === BACKUP_ALARM) void dailyBackup();
  if (alarm.name === REMINDER_ALARM) void schedule();
});
chrome.notifications.onClicked.addListener((notificationId) => {
  const taskId = notificationId.split("::")[0];
  chrome.tabs.create({
    url: `${chrome.runtime.getURL("options.html")}?task=${encodeURIComponent(taskId)}`,
  });
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === "local" &&
    (changes[DATA_KEY] ||
      changes[TASKS_KEY] ||
      changes[MEMBERS_KEY] ||
      changes[SETTINGS_KEY])
  )
    void schedule();
});
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "DATA_CHANGED") {
    void schedule();
    sendResponse({ ok: true });
    return true;
  }
  if (message?.type === "OPEN_DASHBOARD") {
    const tab =
      message.tab === "sheet-sync" || message.tab === "guide"
        ? message.tab
        : "";
    chrome.tabs.create({
      url: `${chrome.runtime.getURL("options.html")}${tab ? `?tab=${tab}` : ""}`,
    });
    sendResponse({ ok: true });
    return true;
  }
  if (message?.type === "SHEET_SYNC_FETCH") {
    void fetchSheetSync(message.endpointUrl, message.accessToken)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((error) =>
        sendResponse({
          ok: false,
          message:
            error instanceof Error
              ? `${error.name}: ${error.message}`
              : String(error),
        }),
      );
    return true;
  }
});
