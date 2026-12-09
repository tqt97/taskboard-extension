/**
 * Taskboard Sheet Sync endpoint.
 *
 * Deploy as a Web app. The endpoint is read-only: it never writes to the
 * spreadsheet and returns only the whitelisted Task 2026 fields.
 */
const CONFIG = {
  spreadsheetId: requiredScriptProperty_("TASKBOARD_SPREADSHEET_ID"),
  sheetName: "Task 2026",
  sheetId: 0,
  headerRow: 5,
  subheaderRow: 6,
  firstDataRow: 7,
  firstColumn: 1,
  columnCount: 20,
  timeZone: "Asia/Saigon",
  maxRecords: 5000,
  maxCellChars: 5000,
  maxResponseChars: 2000000,
};

function requiredScriptProperty_(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value || !value.trim())
    throw new Error("Missing required Script Property: " + name);
  return value.trim();
}

const STATUS_VALUES = [
  "Translating",
  "Estimating",
  "In progress",
  "Dev up - Request SR",
  "Fix SR",
  "QA",
  "Fix request",
  "STG-Release",
  "Waiting action plan",
  "JP confirm",
  "Pending",
  "Done",
];
const STATUS_KEYS = STATUS_VALUES.map(function (value) {
  return normalizeStatus_(value);
});

function doGet(event) {
  try {
    assertAuthorized_(event);
    return json_(readTaskSheet_());
  } catch (error) {
    return json_({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function assertAuthorized_(event) {
  const expected = requiredScriptProperty_("TASKBOARD_SYNC_TOKEN");
  const actual = event && event.parameter ? event.parameter.token : "";
  if (!actual || actual !== expected) throw new Error("Unauthorized");
}

function readTaskSheet_() {
  const spreadsheet = SpreadsheetApp.openById(CONFIG.spreadsheetId);
  const sheet = spreadsheet.getSheetByName(CONFIG.sheetName);
  if (!sheet) throw new Error("Không tìm thấy tab " + CONFIG.sheetName);
  if (sheet.getSheetId() !== CONFIG.sheetId)
    throw new Error("Sheet ID không khớp contract.");

  const warnings = [];
  const lastRow = sheet.getLastRow();
  const records = [];
  if (lastRow >= CONFIG.firstDataRow) {
    const rowCount = lastRow - CONFIG.firstDataRow + 1;
    if (rowCount > CONFIG.maxRecords)
      throw new Error("Số row vượt giới hạn endpoint.");
    const range = sheet.getRange(
      CONFIG.firstDataRow,
      CONFIG.firstColumn,
      rowCount,
      CONFIG.columnCount,
    );
    const rawRows = range.getValues();
    const displayRows = range.getDisplayValues();
    const richRows = range.getRichTextValues();

    for (let index = 0; index < displayRows.length; index++) {
      const rowNumber = CONFIG.firstDataRow + index;
      const displayRow = displayRows[index];
      const rawRow = rawRows[index];
      const richRow = richRows[index];
      if (isEmptyOrStOnly_(displayRow)) continue;

      const values = rowValues_(
        displayRow,
        rawRow,
        richRow,
        rowNumber,
        warnings,
      );
      if (!values.pjBacklog && !values.taskNameVi) {
        warnings.push(
          "Row " + rowNumber + ": thiếu PJ backlog và Task name; bỏ qua.",
        );
        continue;
      }
      records.push({ rowNumber: rowNumber, values: values });
    }
  }

  if (records.length > CONFIG.maxRecords)
    throw new Error("Số record vượt giới hạn endpoint.");

  const payload = {
    schemaVersion: 1,
    source: {
      provider: "google-sheets",
      spreadsheetId: CONFIG.spreadsheetId,
      sheetId: CONFIG.sheetId,
      sheetName: CONFIG.sheetName,
      timeZone: CONFIG.timeZone,
    },
    generatedAt: new Date().toISOString(),
    records: records,
    warnings: warnings,
  };
  const serialized = JSON.stringify(payload);
  if (serialized.length > CONFIG.maxResponseChars)
    throw new Error("Response vượt giới hạn kích thước endpoint.");
  return payload;
}

function rowValues_(display, raw, rich, rowNumber, warnings) {
  return {
    stt: cell_(display, raw, 0),
    receivedDate: dateCell_(display, raw, 1),
    pjBacklog: cell_(display, raw, 2),
    pjBacklogLink: firstRichLink_(rich[2]),
    specJp: cell_(display, raw, 3),
    qaFixRequestJp: cell_(display, raw, 4),
    sourceReviewJp: cell_(display, raw, 5),
    releaseTarget: dateOrTextCell_(display, raw, 6),
    taskNameVi: appendRichLinks_(cell_(display, raw, 7), rich[7]),
    design: cell_(display, raw, 8),
    internalQa: cell_(display, raw, 9),
    testCase: cell_(display, raw, 10),
    releaseDocument: cell_(display, raw, 11),
    priority: cell_(display, raw, 12),
    status: statusCell_(cell_(display, raw, 13), rowNumber, warnings),
    scheduleStart: dateCell_(display, raw, 14),
    devUpEstimate: dateCell_(display, raw, 15),
    note: cell_(display, raw, 16),
    picDev: cell_(display, raw, 17),
    taskType: cell_(display, raw, 18),
    actualTime: cell_(display, raw, 19),
  };
}

function isEmptyOrStOnly_(row) {
  return row.slice(1).every(function (value) {
    return String(value || "").trim() === "";
  });
}

function cell_(display, raw, index) {
  const shown = String(display[index] == null ? "" : display[index]).trim();
  const value = raw[index];
  if (value instanceof Date)
    return Utilities.formatDate(value, CONFIG.timeZone, "yyyy/MM/dd");
  if (typeof value === "number" && shown === "") return value;
  return limit_(shown);
}

function dateCell_(display, raw, index) {
  const value = raw[index];
  if (value instanceof Date)
    return Utilities.formatDate(value, CONFIG.timeZone, "yyyy/MM/dd");
  return limit_(String(display[index] == null ? "" : display[index]).trim());
}

function dateOrTextCell_(display, raw, index) {
  return dateCell_(display, raw, index);
}

function statusCell_(value, rowNumber, warnings) {
  if (value && STATUS_KEYS.indexOf(normalizeStatus_(value)) === -1)
    warnings.push("Row " + rowNumber + ": status chưa có mapping: " + value);
  return value;
}

function normalizeStatus_(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s*-\s*/g, " - ")
    .replace(/\s+/g, " ");
}

function appendRichLinks_(value, richText) {
  if (!richText) return value;
  const links = richLinks_(richText);
  return limit_(value + (links.length ? "\n" + links.join("\n") : ""));
}

function firstRichLink_(richText) {
  return richLinks_(richText)[0] || "";
}

function richLinks_(richText) {
  if (!richText) return [];
  const links = [];
  const runs = richText.getRuns ? richText.getRuns() : [];
  runs.forEach(function (run) {
    const url = run.getLinkUrl && run.getLinkUrl();
    if (url && /^https?:\/\//i.test(url) && links.indexOf(url) === -1)
      links.push(url);
  });
  const singleUrl = richText.getLinkUrl && richText.getLinkUrl();
  if (
    singleUrl &&
    /^https?:\/\//i.test(singleUrl) &&
    links.indexOf(singleUrl) === -1
  )
    links.push(singleUrl);
  return links;
}

function limit_(value) {
  const text = String(value == null ? "" : value);
  return text.length > CONFIG.maxCellChars
    ? text.slice(0, CONFIG.maxCellChars)
    : text;
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
