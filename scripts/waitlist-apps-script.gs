/**
 * Google Apps Script web app for the Parchment waitlist Google Sheet.
 *
 * Deployed as a Web App ("Execute as: Me", "Who has access: Anyone") and
 * called by `server/api/waitlist.post.ts` with a JSON POST body:
 *
 *   {
 *     "name": "Ada Lovelace",
 *     "email": "ada@example.com",
 *     "variant": "A",
 *     "ts": "2026-12-08T20:30:00.000Z",
 *     "ip": "203.0.113.5",
 *     "country": "United States of America",
 *     "countryCode": "US"
 *   }
 *
 * Deployment notes:
 * 1. Open the waitlist Google Sheet -> Extensions -> Apps Script.
 * 2. Replace the script contents with this file (or add `ip` and `country`
 *    handling to your existing `doPost`).
 * 3. Optional: in Project Settings -> Script Properties, set
 *    `IP2LOCATION_API_KEY` if you also want direct Apps Script calls (without
 *    `country` pre-populated) to use a keyed IP2Location.io quota.
 * 4. Click Deploy -> Manage deployments -> Edit (pencil) -> New version ->
 *    Deploy. Using "Manage deployments" preserves the existing `/exec` URL.
 */

const DEFAULT_HEADERS = ["Timestamp", "Name", "Email", "Variant", "IP", "Country"];

const HEADER_ALIASES = {
  ts: ["timestamp", "ts", "date", "created", "created at", "submitted at"],
  name: ["name", "full name"],
  email: ["email", "email address"],
  variant: ["variant", "ab variant", "ab_variant"],
  ip: ["ip", "ip address", "ip_address"],
  country: ["country", "country name", "country_name"],
  countryCode: ["country code", "country_code", "countrycode"],
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const data = JSON.parse(raw);

    const name = String(data.name || "").trim();
    const email = String(data.email || "").trim().toLowerCase();
    const variant = String(data.variant || "A").trim();
    const ts = String(data.ts || new Date().toISOString()).trim();
    const ip = String(data.ip || "").trim();
    let country = String(data.country || "").trim();
    let countryCode = String(data.countryCode || "").trim();

    if (!email) {
      return jsonResponse({ ok: false, error: "Missing email" });
    }

    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    const headers = ensureHeaders(sheet);
    const colIndex = mapColumns(headers);

    // Check for duplicate email (case-insensitive)
    const lastRow = sheet.getLastRow();
    if (lastRow > 1 && colIndex.email !== -1) {
      const emailValues = sheet
        .getRange(2, colIndex.email + 1, lastRow - 1, 1)
        .getValues();
      const isDuplicate = emailValues.some(
        (row) => String(row[0] || "").trim().toLowerCase() === email,
      );
      if (isDuplicate) {
        return jsonResponse({ ok: true, duplicate: true });
      }
    }

    // Fallback IP2Location lookup if a caller supplied `ip` without `country`
    if (!country && ip) {
      const geo = lookupIp2Location(ip);
      if (geo) {
        country = geo.country;
        countryCode = countryCode || geo.countryCode;
      }
    }

    const row = new Array(headers.length).fill("");
    setCell(row, colIndex.ts, ts);
    setCell(row, colIndex.name, safeText(name));
    setCell(row, colIndex.email, safeText(email));
    setCell(row, colIndex.variant, safeText(variant));
    setCell(row, colIndex.ip, safeText(ip));
    setCell(row, colIndex.country, safeText(country));
    setCell(row, colIndex.countryCode, safeText(countryCode));

    sheet.appendRow(row);
    return jsonResponse({ ok: true, duplicate: false });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function ensureHeaders(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(DEFAULT_HEADERS);
    return DEFAULT_HEADERS.slice();
  }

  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const headers = sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map((h) => String(h || "").trim());

  const colIndex = mapColumns(headers);
  const toAdd = [];
  if (colIndex.ip === -1) toAdd.push("IP");
  if (colIndex.country === -1) toAdd.push("Country");

  if (toAdd.length > 0) {
    sheet
      .getRange(1, headers.length + 1, 1, toAdd.length)
      .setValues([toAdd]);
    return headers.concat(toAdd);
  }

  return headers;
}

function mapColumns(headers) {
  const normalized = headers.map((h) => h.toLowerCase().trim());
  const find = (aliases) => normalized.findIndex((h) => aliases.indexOf(h) !== -1);

  return {
    ts: find(HEADER_ALIASES.ts),
    name: find(HEADER_ALIASES.name),
    email: find(HEADER_ALIASES.email),
    variant: find(HEADER_ALIASES.variant),
    ip: find(HEADER_ALIASES.ip),
    country: find(HEADER_ALIASES.country),
    countryCode: find(HEADER_ALIASES.countryCode),
  };
}

function setCell(row, index, value) {
  if (index >= 0 && index < row.length) {
    row[index] = value;
  }
}

function safeText(value) {
  if (!value) return "";
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function lookupIp2Location(ip) {
  try {
    const apiKey = PropertiesService.getScriptProperties().getProperty(
      "IP2LOCATION_API_KEY",
    );
    const url = "https://api.ip2location.io/?ip=" + encodeURIComponent(ip);
    const options = {
      method: "get",
      muteHttpExceptions: true,
      headers: { Accept: "application/json" },
    };
    if (apiKey) {
      options.headers.Authorization = "Bearer " + apiKey.trim();
    }

    const res = UrlFetchApp.fetch(url, options);
    if (res.getResponseCode() !== 200) return null;

    const json = JSON.parse(res.getContentText());
    if (json.error) return null;

    const countryName =
      json.country_name && json.country_name !== "-"
        ? String(json.country_name).trim()
        : "";
    const countryCode =
      json.country_code && json.country_code !== "-"
        ? String(json.country_code).trim()
        : "";

    if (!countryName && !countryCode) return null;
    return {
      country: countryName || countryCode,
      countryCode: countryCode,
    };
  } catch (err) {
    return null;
  }
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
