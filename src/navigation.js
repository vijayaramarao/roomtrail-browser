// SPDX-License-Identifier: GPL-3.0-or-later
const HOME_URL = "about:blank";
const SEARCH_URL = "https://duckduckgo.com/?q=";
const MAX_SAVED_URL_BYTES = 1536;
const MAX_DOWNLOAD_FILENAME_BYTES = 180;
const MAX_DOWNLOAD_EXTENSION_BYTES = 32;
const UTF8_ENCODER = new TextEncoder();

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

function isAllowedPageNavigation(value) {
  return value === HOME_URL || isWebURL(value);
}

// Preserve common embedded-document schemes without permitting external-protocol frame launches.
function isAllowedSubframeNavigation(value) {
  if (isWebURL(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "data:" || url.protocol === "blob:"
      || (url.protocol === "about:" && ["blank", "srcdoc"].includes(url.pathname));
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

function sanitizeSavedURL(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) return "";
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    const sanitized = url.href;
    return UTF8_ENCODER.encode(sanitized).byteLength <= MAX_SAVED_URL_BYTES ? sanitized : "";
  } catch {
    return "";
  }
}

function isWorkspacePartition(value) {
  return typeof value === "string" && /^persist:[a-z0-9._-]{1,128}$/i.test(value);
}

function truncateUtf8(value, maximumBytes) {
  let result = "";
  let bytes = 0;
  for (const character of value) {
    const characterBytes = UTF8_ENCODER.encode(character).byteLength;
    if (bytes + characterBytes > maximumBytes) break;
    result += character;
    bytes += characterBytes;
  }
  return result;
}

function safeDownloadFilename(value) {
  const leaf = String(value ?? "").split(/[\\/]/).pop() || "";
  let filename = leaf
    .replace(/[<>:"|?*\u0000-\u001f\u007f-\u009f]/g, "_")
    .replace(/[ .]+$/g, "");
  if (!filename || filename === "." || filename === "..") return "download";
  if (UTF8_ENCODER.encode(filename).byteLength > MAX_DOWNLOAD_FILENAME_BYTES) {
    const dot = filename.lastIndexOf(".");
    const extension = dot > 0 ? filename.slice(dot) : "";
    const extensionBytes = UTF8_ENCODER.encode(extension).byteLength;
    if (extensionBytes > 1 && extensionBytes <= MAX_DOWNLOAD_EXTENSION_BYTES) {
      const stem = truncateUtf8(filename.slice(0, dot), MAX_DOWNLOAD_FILENAME_BYTES - extensionBytes)
        .replace(/[ .]+$/g, "");
      filename = stem ? stem + extension : truncateUtf8(filename, MAX_DOWNLOAD_FILENAME_BYTES);
    } else {
      filename = truncateUtf8(filename, MAX_DOWNLOAD_FILENAME_BYTES).replace(/[ .]+$/g, "");
    }
  }
  if (!filename || filename === "." || filename === "..") return "download";
  const windowsBasename = filename.split(".", 1)[0].replace(/[ .]+$/g, "");
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(windowsBasename)) return "download";
  return filename;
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

function sanitizeNavigationWarning(value) {
  const message = value instanceof Error ? value.message : String(value || "");
  if (!/(?:^|electron:\s*)Failed to load URL:/i.test(message)) return null;
  const error = message.match(/\bwith error:\s*(ERR_[A-Z0-9_]+)\b/i)?.[1].toUpperCase() || "ERR_LOAD_FAILED";
  return `Page failed to load (${error}).`;
}

module.exports = { MAX_DOWNLOAD_FILENAME_BYTES, MAX_SAVED_URL_BYTES, normalizedURL, isWebURL, isAllowedPageNavigation, isAllowedSubframeNavigation, hostnameOf, sanitizeSavedURL, isWorkspacePartition, safeDownloadFilename, formatFilterDebug, sanitizeNavigationWarning };
