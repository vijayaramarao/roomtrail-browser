// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { ElectronBlocker, Request } = require("@ghostery/adblocker-electron");
const { MAX_DOWNLOAD_FILENAME_BYTES, MAX_SAVED_URL_BYTES, normalizedURL, isAllowedPageNavigation, isAllowedSubframeNavigation, hostnameOf, sanitizeSavedURL, isWorkspacePartition, safeDownloadFilename, formatFilterDebug, sanitizeNavigationWarning } = require("../src/navigation");

for (const input of [
  "/home/person/private.txt",
  "./private.txt",
  "../private.txt",
  "~/private.txt",
  "C:\\Users\\person\\private.txt",
  "C:/Users/person/private.txt",
  "\\\\server\\share\\private.txt",
  "file:///home/person/private.txt",
  "mailto:test@example.invalid",
  "tel:+61000000000",
  "sms:+61000000000?body=private",
  "intent://private/#Intent;scheme=https;end",
  "ms-settings:privacy",
  "ftp://127.0.0.1/private",
  "roomtrail-test://private",
  "javascript:alert(1)",
  "data:text/plain,private"
]) {
  assert.equal(normalizedURL(input), null, `unsafe input must not become a request or search: ${input}`);
}
assert.equal(normalizedURL("example.com"), "https://example.com/");
assert.equal(normalizedURL("https://example.com/path"), "https://example.com/path");
assert.equal(normalizedURL("privacy browser"), "https://duckduckgo.com/?q=privacy%20browser");
assert.equal(hostnameOf("https://Sub.Example.com./path"), "sub.example.com");
for (const url of ["https://example.com/", "http://127.0.0.1/", "about:blank"]) assert.equal(isAllowedPageNavigation(url), true);
for (const url of ["file:///private.txt", "mailto:test@example.invalid", "tel:+61000000000", "sms:+61000000000?body=test", "intent://test/#Intent;scheme=https;end", "ms-settings:privacy", "ftp://127.0.0.1/test", "data:text/plain,test", "javascript:void 0", "roomtrail-test://target", "about:srcdoc", "C:\\\\private.txt", ""]) {
  assert.equal(isAllowedPageNavigation(url), false, `page navigation must reject: ${url}`);
}
for (const url of ["https://example.com/frame", "http://127.0.0.1/frame", "about:blank", "about:blank#frame", "about:srcdoc", "data:text/html,frame", "blob:https://example.com/id"]) {
  assert.equal(isAllowedSubframeNavigation(url), true, `subframe navigation must preserve compatible content: ${url}`);
}
for (const url of ["file:///private.txt", "mailto:test@example.invalid", "tel:+61000000000", "sms:+61000000000?body=test", "intent://test/#Intent;scheme=https;end", "ms-settings:privacy", "ftp://127.0.0.1/test", "roomtrail-test://target", "javascript:void 0", "about:config", ""]) {
  assert.equal(isAllowedSubframeNavigation(url), false, `subframe navigation must reject: ${url}`);
}

assert.equal(
  sanitizeSavedURL("https://dummy-user:dummy-password@sub.example.test:8443/kept/path?dummy-token=private#dummy-fragment"),
  "https://sub.example.test:8443/kept/path"
);
assert.equal(sanitizeSavedURL("http://example.test/path?changes=app-state"), "http://example.test/path");
const savedURLPrefix = "https://example.test/";
const maximumSavedURL = savedURLPrefix + "a".repeat(MAX_SAVED_URL_BYTES - Buffer.byteLength(savedURLPrefix));
assert.equal(sanitizeSavedURL(maximumSavedURL), maximumSavedURL);
assert.equal(sanitizeSavedURL(maximumSavedURL + "a"), "", "overlong saved URL rejected");
for (const value of ["file:///private/path", "about:blank", "not a URL", null]) {
  assert.equal(sanitizeSavedURL(value), "", `non-HTTP(S) saved URL rejected: ${String(value)}`);
}

for (const value of ["persist:space_0123456789abcdef", "persist:roomtrail_legacy_1", "persist:workspace.name-1"]) {
  assert.equal(isWorkspacePartition(value), true, `persistent workspace partition accepted: ${value}`);
}
for (const value of ["", "default", "persist:", "temporary", "persist:../shared", "persist:space/name", `persist:${"x".repeat(129)}`, null]) {
  assert.equal(isWorkspacePartition(value), false, `unsafe workspace partition rejected: ${String(value)}`);
}

for (const [suggestion, expected] of [
  ["report.pdf", "report.pdf"], ["archive.tar.gz", "archive.tar.gz"], [".env", ".env"],
  ["../invoice.pdf", "invoice.pdf"], ["folder\\photo.jpg", "photo.jpg"],
  ["line\nbreak.txt", "line_break.txt"], ["control\u0000name.txt", "control_name.txt"],
  ["bad<name>:file?.txt", "bad_name__file_.txt"], ["trailing.txt. ", "trailing.txt"],
  ["", "download"], [".", "download"], ["..", "download"], ["path/..", "download"],
  ["COM10.log", "COM10.log"], ["console.txt", "console.txt"]
]) {
  assert.equal(safeDownloadFilename(suggestion), expected, `safe download filename for ${JSON.stringify(suggestion)}`);
}
for (const device of ["CON", "PRN", "AUX", "NUL", ...Array.from({ length: 9 }, (_, i) => `COM${i + 1}`), ...Array.from({ length: 9 }, (_, i) => `LPT${i + 1}`)]) {
  assert.equal(safeDownloadFilename(device.toLowerCase()), "download", `${device} device basename`);
  assert.equal(safeDownloadFilename(`${device}.report.txt`), "download", `${device} device basename with extension`);
}
const maximumDownloadName = "a".repeat(MAX_DOWNLOAD_FILENAME_BYTES - 4) + ".txt";
assert.equal(safeDownloadFilename(maximumDownloadName), maximumDownloadName, "download filename at byte limit retained");
assert.equal(safeDownloadFilename("a".repeat(MAX_DOWNLOAD_FILENAME_BYTES) + ".txt"), maximumDownloadName, "extension retained when long filename truncated");
const boundedUnicodeDownload = safeDownloadFilename("🫏".repeat(MAX_DOWNLOAD_FILENAME_BYTES) + ".pdf");
assert.equal(Buffer.byteLength(boundedUnicodeDownload), MAX_DOWNLOAD_FILENAME_BYTES);
assert.equal(boundedUnicodeDownload.endsWith(".pdf"), true);
assert.equal(boundedUnicodeDownload.includes("�"), false, "download filename must not split Unicode characters");

const filterDebug = formatFilterDebug({
  resourceType: "xhr",
  url: "https://user:password@Sub.Example.com:8443/private/path?token=secret#fragment",
  referrer: "https://source-user:source-password@Origin.Example/private?account=secret#section"
}, 42, true);
assert.equal(filterDebug, "[roomtrail-filter-check] request=xhr host=sub.example.com source=origin.example contents=42 paused=true");
for (const sensitiveValue of ["user", "password", "8443", "private", "token", "secret", "fragment", "account", "section"]) {
  assert.equal(filterDebug.includes(sensitiveValue), false, `filter diagnostics must omit ${sensitiveValue}`);
}
assert.equal(
  formatFilterDebug({ resourceType: "xhr\nleaked=value", url: "not a URL", referrer: "file:///private" }, "42\nleaked=value", false),
  "[roomtrail-filter-check] request=other host= source= contents=none paused=false"
);
const failedNavigationWarning = "electron: Failed to load URL: https://user:password@example.test/private?token=ERR_FAKE_SECRET#fragment with error: ERR_CONNECTION_REFUSED";
assert.equal(sanitizeNavigationWarning(failedNavigationWarning), "Page failed to load (ERR_CONNECTION_REFUSED).");
assert.equal(sanitizeNavigationWarning("Failed to load URL: sensitive details without a bounded code"), "Page failed to load (ERR_LOAD_FAILED).");
assert.equal(sanitizeNavigationWarning("unrelated warning with https://example.test/private?token=secret"), null);

const lists = ["src/filters/easylist.txt", "src/filters/easyprivacy.txt"]
  .map(file => fs.readFileSync(file, "utf8"));
const blocker = ElectronBlocker.parse(lists.join("\n"));
function request(url, type, sourceUrl = "https://publisher.example/article") {
  return Request.fromRawDetails({ requestId: url, tabId: 1, url, sourceUrl, type });
}
assert.equal(blocker.match(request("https://google-analytics.com/g/collect", "script")).match, true);
assert.equal(blocker.match(request("https://ad.doubleclick.net/pagead/id", "image")).match, true);
assert.equal(blocker.match(request("https://publisher.example/content.js", "script")).match, false);
process.stdout.write("Privacy checks passed: local paths/schemes rejected; saved HTTP(S) URLs are byte-bounded and omit credentials, queries, and fragments; workspace partitions require bounded persistent identifiers; download suggestions sanitized and byte-bounded; filter diagnostics sanitized; bundled tracker rules match; first-party content allowed.\n");
