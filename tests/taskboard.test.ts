import { describe, expect, it } from "vitest";
import {
  fromDateTimeInput,
  fromMilestoneDateTimeInput,
  checklistFromText,
  compareTasksByDate,
  compareTasksByUrgency,
  formatDuration,
  getTaskSchedule,
  isSafeHttpUrl,
  toDateTimeInput,
  releaseReadiness,
} from "../src/lib/format";
import { normalizeAppData } from "../src/lib/storage";
import { parseImport, toCsv } from "../src/lib/transfer";
import { nextSnoozeAt } from "../src/lib/reminder";
import { EMPTY_DATA } from "../src/lib/types";
import { buildSheetSyncPlan } from "../src/lib/sheet-sync";

describe("taskboard data boundaries", () => {
  it("maps a Sheet snapshot by stable ticket identity and preserves local fields", () => {
    const current = normalizeAppData({
      members: [{ id: "m1", name: "Kieu" }],
      tasks: [
        {
          id: "local",
          title: "Old",
          note: "local note",
          checklist: [{ id: "c", text: "keep", done: true }],
          source: {
            system: "google_sheets",
            spreadsheetId: "sheet",
            sheetId: 0,
            externalId: "gs:sheet:0:MENSQZIN-1",
            mappingVersion: 1,
          },
        },
      ],
    });
    const plan = buildSheetSyncPlan(current, {
      schemaVersion: 1,
      source: {
        provider: "google-sheets",
        spreadsheetId: "sheet",
        sheetId: 0,
        sheetName: "Task 2026",
        timeZone: "Asia/Saigon",
      },
      generatedAt: "2026-12-04T00:00:00.000Z",
      records: [
        {
          rowNumber: 8,
          values: {
            pjBacklog: "MENSQZIN-1",
            taskNameVi: "New task",
            status: "Dev up - Request SR",
            receivedDate: "2026/12/04",
            picDev: "Kieu",
          },
        },
      ],
    });
    expect(plan.changes[0].action).toBe("update");
    expect(plan.data.tasks[0].id).toBe("local");
    expect(plan.data.tasks[0].status).toBe("dev_up");
    expect(plan.data.tasks[0].note).toBe("local note");
    expect(plan.data.tasks[0].checklist[0].text).toBe("keep");
  });

  it("skips duplicate Sheet identities instead of overwriting local data twice", () => {
    const plan = buildSheetSyncPlan(EMPTY_DATA, {
      schemaVersion: 1,
      source: {
        provider: "google-sheets",
        spreadsheetId: "sheet",
        sheetId: 0,
        sheetName: "Task 2026",
        timeZone: "Asia/Saigon",
      },
      generatedAt: "2026-12-04T00:00:00.000Z",
      records: [
        {
          rowNumber: 8,
          values: { pjBacklog: "MENSQZIN-1", taskNameVi: "One" },
        },
        {
          rowNumber: 9,
          values: { pjBacklog: "MENSQZIN-1", taskNameVi: "Two" },
        },
      ],
    });
    expect(plan.data.tasks).toHaveLength(1);
    expect(plan.conflicts).toBe(1);
  });

  it("normalizes Sheet status spacing around the deployment separator", () => {
    const plan = buildSheetSyncPlan(EMPTY_DATA, {
      schemaVersion: 1,
      source: {
        provider: "google-sheets",
        spreadsheetId: "sheet",
        sheetId: 0,
        sheetName: "Task 2026",
        timeZone: "Asia/Saigon",
      },
      generatedAt: "2026-12-04T00:00:00.000Z",
      records: [
        {
          rowNumber: 53,
          values: { pjBacklog: "MENSQZIN-53", status: "STG - Release" },
        },
      ],
    });
    expect(plan.data.tasks[0].status).toBe("staging_up");
    expect(plan.warnings).toHaveLength(0);
  });

  it("assigns Sheet PIC All to active members only", () => {
    const plan = buildSheetSyncPlan(
      normalizeAppData({
        members: [
          { id: "active", name: "Active", status: "active" },
          { id: "inactive", name: "Inactive", status: "inactive" },
        ],
      }),
      {
        schemaVersion: 1,
        source: {
          provider: "google-sheets",
          spreadsheetId: "sheet",
          sheetId: 0,
          sheetName: "Task 2026",
          timeZone: "Asia/Saigon",
        },
        generatedAt: "2026-12-04T00:00:00.000Z",
        records: [
          {
            rowNumber: 12,
            values: { pjBacklog: "MENSQZIN-12", picDev: "ALL" },
          },
        ],
      },
    );
    expect(plan.data.tasks[0].memberIds).toEqual(["active"]);
  });

  it("maps the PJ backlog spec link and actual hours", () => {
    const plan = buildSheetSyncPlan(EMPTY_DATA, {
      schemaVersion: 1,
      source: {
        provider: "google-sheets",
        spreadsheetId: "sheet",
        sheetId: 0,
        sheetName: "Task 2026",
        timeZone: "Asia/Saigon",
      },
      generatedAt: "2026-12-04T00:00:00.000Z",
      records: [
        {
          rowNumber: 20,
          values: {
            pjBacklog: "MENSQZIN-20",
            pjBacklogLink: "https://example.test/spec/20",
            actualTime: "160h",
          },
        },
      ],
    });
    expect(plan.data.tasks[0].links.spec).toBe("https://example.test/spec/20");
    expect(plan.data.tasks[0].actualTimeHours).toBe(160);
  });

  it("maps Sheet note to one updatable Google Sheet comment", () => {
    const base = normalizeAppData({
      tasks: [
        {
          id: "local-note",
          title: "Old",
          comments: [
            {
              id: "sheet-comment",
              author: "Google Sheet",
              content: "Old note",
              createdAt: "2026-12-01T00:00:00.000Z",
            },
          ],
          source: {
            system: "google_sheets",
            spreadsheetId: "sheet",
            sheetId: 0,
            externalId: "gs:sheet:0:MENSQZIN-30",
            mappingVersion: 1,
          },
        },
      ],
    });
    const plan = buildSheetSyncPlan(base, {
      schemaVersion: 1,
      source: {
        provider: "google-sheets",
        spreadsheetId: "sheet",
        sheetId: 0,
        sheetName: "Task 2026",
        timeZone: "Asia/Saigon",
      },
      generatedAt: "2026-12-04T00:00:00.000Z",
      records: [
        {
          rowNumber: 30,
          values: { pjBacklog: "MENSQZIN-30", note: "New note" },
        },
      ],
    });
    expect(plan.data.tasks[0].comments).toHaveLength(1);
    expect(plan.data.tasks[0].comments[0].content).toBe("New note");
    expect(plan.data.tasks[0].comments[0].id).toBe("sheet-comment");
  });
  it("normalizes legacy and invalid data without dropping valid records", () => {
    const data = normalizeAppData({
      members: [
        { id: "m1", name: "  Linh  " },
        { id: "m1", name: "Duplicate" },
        { id: "empty", name: "   " },
      ],
      tasks: [
        {
          id: "t1",
          title: "  Ship feature  ",
          taskSize: "large",
          deadline: "2026-01-02T02:00:00.000Z",
          status: "bad-status",
          priority: "bad-priority",
          memberIds: ["m1", "missing"],
          startAt: "2026-01-01T02:00:00.000Z",
          note: " waiting for confirm ",
          level: "hard",
          checklist: [{ id: "c1", text: " Verify ", done: true }],
        },
        { id: "invalid", title: "Invalid date", deadline: "not-a-date" },
      ],
      settings: {
        timezone: "Not/AZone",
        displayName: "  ",
        reminders: { deadline: { enabled: true, amount: 9999, unit: "days" } },
      },
    });

    expect(data.members).toHaveLength(1);
    expect(data.tasks).toHaveLength(1);
    expect(data.tasks[0].title).toBe("Ship feature");
    expect(data.tasks[0].memberIds).toEqual(["m1"]);
    expect(data.tasks[0].note).toBe("waiting for confirm");
    expect(data.tasks[0].level).toBe("hard");
    expect(data.tasks[0].taskSize).toBe("large");
    expect(data.tasks[0].startAt).toBe("2026-01-01T02:00:00.000Z");
    expect(data.tasks[0].checklist[0].text).toBe("Verify");
    expect(data.tasks[0].status).toBe("todo");
    expect(data.tasks[0].releaseTracking).toEqual({ qaChecks: [] });
    expect(data.settings.timezone).toBe(EMPTY_DATA.settings.timezone);
    expect(data.settings.displayName).toBe(EMPTY_DATA.settings.displayName);
    expect(data.settings.reminders.deadline.amount).toBe(
      EMPTY_DATA.settings.reminders.deadline.amount,
    );
  });

  it("tracks QA confirmations and release readiness", () => {
    const data = normalizeAppData({ tasks: [{
      id: "release-task",
      title: "Release task",
      status: "done",
      releaseTracking: {
        qaChecks: [
          { id: "qa1", question: "Kiểm tra luồng chính", confirmed: true, confirmedBy: "TuanTQ", confirmedAt: "2026-12-05T10:00:00.000Z" },
          { question: "   " },
        ],
        releaseNote: "  Fixed checkout  ",
        releasedAt: "2026-12-05T11:00:00.000Z",
        releasedBy: "TuanTQ",
      },
    }] });
    expect(data.tasks[0].releaseTracking.qaChecks).toHaveLength(1);
    expect(releaseReadiness(data.tasks[0])).toMatchObject({ ready: true, released: true });
  });

  it("normalizes and formats execution duration", () => {
    const data = normalizeAppData({
      tasks: [{ id: "duration", title: "Estimate", durationHours: 1.5 }],
    });

    expect(data.tasks[0].durationHours).toBe(1.5);
    expect(formatDuration(data.tasks[0].durationHours)).toBe("1 giờ 30 phút");
  });

  it("keeps tasks without a deadline", () => {
    const data = normalizeAppData({
      tasks: [
        { id: "no-deadline", title: "Plan later" },
        { id: "empty-deadline", title: "Plan later too", deadline: "" },
      ],
    });

    expect(data.tasks).toHaveLength(2);
    expect(data.tasks[0].deadline).toBeUndefined();
    expect(data.tasks[1].deadline).toBeUndefined();
  });

  it("keeps the new workflow statuses and received date", () => {
    const data = normalizeAppData({
      tasks: [
        {
          id: "fix-bug-1",
          title: "Fix checkout bug",
          status: "fix_bug",
          receivedAt: "2026-01-05T02:00:00.000Z",
        },
      ],
    });

    expect(data.tasks[0].status).toBe("fix_bug");
    expect(data.tasks[0].receivedAt).toBe("2026-01-05T02:00:00.000Z");
  });

  it("accepts deployment workflow statuses", () => {
    const data = normalizeAppData({
      tasks: [
        { id: "dev", title: "Deploy dev", status: "dev_up" },
        { id: "staging", title: "Deploy staging", status: "staging_up" },
      ],
    });

    expect(data.tasks.map((task) => task.status)).toEqual([
      "dev_up",
      "staging_up",
    ]);
  });

  it("maps the legacy JP confirmation status to devup review", () => {
    const data = normalizeAppData({
      tasks: [{ id: "legacy", title: "Legacy", status: "waiting_jp_confirm" }],
    });

    expect(data.tasks[0].status).toBe("devup_review");
  });

  it("round-trips datetime-local values in the configured timezone", () => {
    const iso = fromDateTimeInput("2026-01-02T09:30", "Asia/Ho_Chi_Minh");
    expect(toDateTimeInput(iso, "Asia/Ho_Chi_Minh")).toBe("2026-01-02T09:30");
  });

  it("defaults new milestone dates to noon without changing existing times", () => {
    expect(
      toDateTimeInput(
        fromMilestoneDateTimeInput(
          "2026-01-02T00:00",
          "Asia/Ho_Chi_Minh",
          true,
        ),
        "Asia/Ho_Chi_Minh",
      ),
    ).toBe("2026-01-02T12:00");
    expect(
      toDateTimeInput(
        fromMilestoneDateTimeInput("2026-01-02T00:00", "Asia/Ho_Chi_Minh"),
        "Asia/Ho_Chi_Minh",
      ),
    ).toBe("2026-01-02T00:00");
  });

  it("preserves notes and rejects unsafe imported link values", () => {
    const report = parseImport(
      JSON.stringify({
        tasks: [
          {
            id: "t1",
            title: "Waiting",
            deadline: "2026-01-02T02:00:00.000Z",
            note: "Waiting for client confirmation",
            level: "expert",
            links: {
              pr: "https://example.test/pr",
              testcase: "https://example.test/testcase",
              injected: "bad",
            },
          },
        ],
        settings: { timezone: "invalid" },
      }),
      EMPTY_DATA,
      "merge",
    );

    expect(report.data.tasks[0].note).toBe("Waiting for client confirmation");
    expect(report.data.tasks[0].level).toBe("expert");
    expect(report.data.tasks[0].links).toEqual({
      pr: "https://example.test/pr",
      testcase: "https://example.test/testcase",
    });
    expect(report.data.settings.timezone).toBe(EMPTY_DATA.settings.timezone);
    expect(toCsv(report.data)).toContain("Waiting for client confirmation");
  });

  it("keeps recovery state and normalizes comment history", () => {
    const data = normalizeAppData({
      tasks: [
        {
          id: "t-recovery",
          title: "Archive me",
          deadline: "2026-01-02T02:00:00.000Z",
          archivedAt: "2026-01-02T03:00:00.000Z",
          snoozedUntil: "2026-01-02T04:00:00.000Z",
          comments: [
            {
              id: "c1",
              author: " Linh ",
              content: " Waiting for confirm ",
              createdAt: "2026-01-02T02:00:00.000Z",
            },
          ],
        },
      ],
    });

    expect(data.tasks[0].archivedAt).toBe("2026-01-02T03:00:00.000Z");
    expect(data.tasks[0].snoozedUntil).toBe("2026-01-02T04:00:00.000Z");
    expect(data.tasks[0].comments[0]).toMatchObject({
      author: "Linh",
      content: "Waiting for confirm",
    });
  });

  it("accepts only safe web URLs", () => {
    expect(isSafeHttpUrl("https://example.test/task")).toBe(true);
    expect(isSafeHttpUrl("http://example.test/task")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,hello")).toBe(false);
  });

  it("preserves checklist identity when lines are reordered", () => {
    const result = checklistFromText("Review code\nWrite tests", [
      { id: "a", text: "Write tests", done: true },
      { id: "b", text: "Review code", done: false },
    ]);

    expect(result).toEqual([
      { id: "b", text: "Review code", done: false },
      { id: "a", text: "Write tests", done: true },
    ]);
  });

  it("schedules the alarm to wake a snoozed task", () => {
    const now = Date.parse("2026-01-02T00:00:00.000Z");
    const wakeAt = Date.parse("2026-01-02T01:00:00.000Z");
    const task = normalizeAppData({
      tasks: [
        {
          id: "snoozed",
          title: "Snoozed",
          deadline: "2026-01-03T00:00:00.000Z",
          snoozedUntil: "2026-01-02T01:00:00.000Z",
        },
      ],
    }).tasks;

    expect(nextSnoozeAt(task, now)).toBe(wakeAt);
    expect(nextSnoozeAt(task, wakeAt)).toBe(Infinity);
  });

  it("sorts popup tasks by urgency before completion state", () => {
    const now = Date.parse("2026-01-02T00:00:00.000Z");
    const task = (id: string, deadline: string, status = "todo" as const) =>
      normalizeAppData({
        tasks: [
          {
            id,
            title: id,
            deadline,
            status,
            priority: "medium",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      }).tasks[0];

    const overdue = task("overdue", "2026-01-01T23:00:00.000Z");
    const soon = task("soon", "2026-01-03T00:00:00.000Z");
    const done = task("done", "2026-01-01T00:00:00.000Z", "done");
    const devUp = normalizeAppData({
      tasks: [
        {
          id: "dev-up",
          title: "Dev up",
          status: "dev_up",
          deadline: "2026-01-01T00:00:00.000Z",
          staging: "2026-01-04T00:00:00.000Z",
        },
      ],
    }).tasks[0];

    expect(compareTasksByUrgency(overdue, soon, now)).toBeLessThan(0);
    expect(compareTasksByUrgency(soon, done, now)).toBeLessThan(0);
    expect(compareTasksByUrgency(devUp, overdue, now)).toBeGreaterThan(0);
  });

  it("sorts popup tasks by selected dates and keeps missing dates last", () => {
    const task = (id: string, patch: Record<string, unknown>) =>
      normalizeAppData({
        tasks: [
          { id, title: id, updatedAt: "2026-01-03T00:00:00.000Z", ...patch },
        ],
      }).tasks[0];
    const missing = task("missing", {});
    const earlier = task("earlier", {
      deadline: "2026-01-01T00:00:00.000Z",
    });
    const later = task("later", { deadline: "2026-01-02T00:00:00.000Z" });

    expect(compareTasksByDate(earlier, later, "deadline")).toBeLessThan(0);
    expect(compareTasksByDate(later, missing, "deadline")).toBeLessThan(0);
  });

  it("uses the active workflow milestone instead of always using the deadline", () => {
    const task = (patch: Record<string, unknown>) =>
      normalizeAppData({
        tasks: [
          {
            id: "workflow",
            title: "Workflow",
            deadline: "2026-01-01T00:00:00.000Z",
            devup: "2026-01-03T00:00:00.000Z",
            staging: "2026-01-04T00:00:00.000Z",
            ...patch,
          },
        ],
      }).tasks[0];
    const now = Date.parse("2026-01-02T00:00:00.000Z");

    expect(getTaskSchedule(task({ status: "dev_up" }), now)).toMatchObject({
      label: "Staging up",
      date: "2026-01-04T00:00:00.000Z",
      overdue: false,
    });
    expect(
      getTaskSchedule(
        task({
          status: "in_progress",
          devup: "2026-01-01T00:00:00.000Z",
        }),
        now,
      ),
    ).toMatchObject({ label: "Devup", overdue: true });
    expect(
      getTaskSchedule(
        task({
          status: "staging_up",
          release: "2026-01-01T00:00:00.000Z",
        }),
        now,
      ),
    ).toMatchObject({ label: "Release", overdue: true });
    expect(getTaskSchedule(task({ status: "done" }), now).overdue).toBe(false);
    expect(getTaskSchedule(task({ status: "release" }), now)).toMatchObject({
      label: "Release",
      activeMilestone: undefined,
      overdue: false,
    });
  });
});
