// SPDX-License-Identifier: GPL-3.0-or-later

const MAX_PAGE_TITLE_BYTES = 256;
const MAX_PAGE_URL_DISPLAY_BYTES = 4096;
const ELLIPSIS = "…";
const ELLIPSIS_BYTES = new TextEncoder().encode(ELLIPSIS).byteLength;
const UTF8_ENCODER = new TextEncoder();

function safeTitleCharacter(character) {
  const code = character.codePointAt(0);
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f) ? " " : character;
}

function sanitizePageTitle(value) {
  if (typeof value !== "string" || !value) return "";
  const parts = [];
  let bytes = 0;
  let truncated = false;
  for (const character of value) {
    const safe = safeTitleCharacter(character);
    const length = UTF8_ENCODER.encode(safe).byteLength;
    if (bytes + length > MAX_PAGE_TITLE_BYTES) { truncated = true; break; }
    parts.push([safe, length]);
    bytes += length;
  }
  if (truncated) {
    while (parts.length && bytes + ELLIPSIS_BYTES > MAX_PAGE_TITLE_BYTES) bytes -= parts.pop()[1];
  }
  const title = parts.map(part => part[0]).join("").replace(/\s+/g, " ").trim();
  return truncated ? `${title}${ELLIPSIS}` : title;
}

function sanitizePageURL(value) {
  if (typeof value !== "string" || !value) return "";
  const parts = [];
  let bytes = 0;
  for (const character of value) {
    const length = UTF8_ENCODER.encode(character).byteLength;
    if (bytes + length > MAX_PAGE_URL_DISPLAY_BYTES) {
      while (parts.length && bytes + ELLIPSIS_BYTES > MAX_PAGE_URL_DISPLAY_BYTES) bytes -= parts.pop()[1];
      return parts.map(part => part[0]).join("") + ELLIPSIS;
    }
    parts.push([character, length]);
    bytes += length;
  }
  return value;
}

function pageURLState(value) {
  const fullUrl = typeof value === "string" ? value : "";
  const url = sanitizePageURL(fullUrl);
  return { url, truncated: url !== fullUrl };
}

module.exports = { MAX_PAGE_TITLE_BYTES, MAX_PAGE_URL_DISPLAY_BYTES, pageURLState, sanitizePageTitle, sanitizePageURL };
