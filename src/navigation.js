// SPDX-License-Identifier: GPL-3.0-or-later
const HOME_URL = "about:blank";
const SEARCH_URL = "https://duckduckgo.com/?q=";

function normalizedURL(value) {
  const input = String(value || "").trim();
  if (!input || input === HOME_URL) return HOME_URL;
  if (/^(?:[\\/]|\.{1,2}[\\/]|~[\\/]|[a-z]:[\\/]|\\\\)/i.test(input)) return null;
  try {
    const parsed = new URL(input);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
  } catch {}
  if (/^[a-z0-9.-]+(?::\d+)?(?:\/[^\s]*)?$/i.test(input) && input.includes(".")) {
    try { return new URL("https://" + input).href; } catch {}
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(input)) return null;
  return SEARCH_URL + encodeURIComponent(input);
}

function isWebURL(value) {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

function hostnameOf(value) {
  try {
    return isWebURL(value) ? new URL(value).hostname.toLowerCase().replace(/\.$/, "") : "";
  } catch {
    return "";
  }
}

const FILTER_RESOURCE_TYPES = new Set([
  "mainFrame", "subFrame", "stylesheet", "script", "image", "font", "object",
  "xhr", "ping", "cspReport", "media", "webSocket", "other"
]);

function formatFilterDebug(details = {}, contentsId, paused = false) {
  const requestType = FILTER_RESOURCE_TYPES.has(details?.resourceType) ? details.resourceType : "other";
  const safeContentsId = Number.isSafeInteger(contentsId) && contentsId >= 0 ? contentsId : "none";
  return `[roomtrail-filter-check] request=${requestType} host=${hostnameOf(details?.url)} source=${hostnameOf(details?.referrer)} contents=${safeContentsId} paused=${paused === true}`;
}

module.exports = { normalizedURL, isWebURL, hostnameOf, formatFilterDebug };
