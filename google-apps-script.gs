const SHEET_NAME = "";
const SECRET = "";

function normalizeStatus(value) {
  const status = String(value || "").trim().toLowerCase();

  if (["green", "complete", "completed", "done", "finish", "finished"].includes(status)) {
    return "Completed";
  }

  if (["yellow", "in progress", "inprogress", "progress", "ongoing"].includes(status)) {
    return "Inprogress";
  }

  return "Pending";
}

function normalizeHeader(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function findColumn(headers, names) {
  return headers.findIndex((header) => names.includes(header));
}

function updateSiteProgress(payload) {
  if (SECRET && payload.secret !== SECRET) {
    throw new Error("Invalid update secret.");
  }

  const siteId = String(payload.site_id || "").trim();
  const progress = normalizeStatus(payload.progress || payload.status);

  if (!siteId) {
    throw new Error("site_id is required.");
  }

  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = SHEET_NAME
    ? spreadsheet.getSheetByName(SHEET_NAME)
    : spreadsheet.getSheets()[0];

  if (!sheet) {
    throw new Error(SHEET_NAME ? `Sheet "${SHEET_NAME}" was not found.` : "No sheet tab was found.");
  }

  const range = sheet.getDataRange();
  const values = range.getValues();

  if (values.length < 1) {
    throw new Error("Sheet has no header row.");
  }

  const headers = values[0].map(normalizeHeader);
  const siteIdColumn = findColumn(headers, ["site_id", "jen2_id", "siteid", "id"]);
  const progressColumn = findColumn(headers, ["progress", "traffic_status", "status", "survey_status", "mark"]);

  if (siteIdColumn < 0 || progressColumn < 0) {
    throw new Error("Sheet must include site_id or jen2_id, and progress or status columns.");
  }

  for (let rowIndex = 1; rowIndex < values.length; rowIndex += 1) {
    if (String(values[rowIndex][siteIdColumn]).trim() === siteId) {
      sheet.getRange(rowIndex + 1, progressColumn + 1).setValue(progress);
      return { ok: true, site_id: siteId, progress };
    }
  }

  throw new Error(`Site ID "${siteId}" was not found.`);
}

function doPost(event) {
  try {
    const payload = JSON.parse(event.postData.contents || "{}");
    return jsonResponse(updateSiteProgress(payload));
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message });
  }
}

function doGet(event) {
  try {
    const params = event.parameter || {};

    if (params.site_id || params.status || params.progress) {
      return jsonResponse(updateSiteProgress(params));
    }

    return jsonResponse({
      ok: true,
      message: "Jendela dashboard Google Sheet update endpoint is ready.",
    });
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message });
  }
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
