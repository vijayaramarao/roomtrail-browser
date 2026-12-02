// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { ElectronBlocker, Request } = require("@ghostery/adblocker-electron");
const { normalizedURL, hostnameOf, formatFilterDebug } = require("../src/navigation");

for (const input of [
  "/home/person/private.txt",
  "./private.txt",
  "../private.txt",
  "~/private.txt",
  "C:\\Users\\person\\private.txt",
  "C:/Users/person/private.txt",
  "\\\\server\\share\\private.txt",
  "file:///home/person/private.txt",
  "javascript:alert(1)",
  "data:text/plain,private"
]) {
  assert.equal(normalizedURL(input), null, `unsafe input must not become a request or search: ${input}`);
}
assert.equal(normalizedURL("example.com"), "https://example.com/");
assert.equal(normalizedURL("https://example.com/path"), "https://example.com/path");
assert.equal(normalizedURL("privacy browser"), "https://duckduckgo.com/?q=privacy%20browser");
assert.equal(hostnameOf("https://Sub.Example.com./path"), "sub.example.com");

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

const lists = ["src/filters/easylist.txt", "src/filters/easyprivacy.txt"]
  .map(file => fs.readFileSync(file, "utf8"));
const blocker = ElectronBlocker.parse(lists.join("\n"));
function request(url, type, sourceUrl = "https://publisher.example/article") {
  return Request.fromRawDetails({ requestId: url, tabId: 1, url, sourceUrl, type });
}
assert.equal(blocker.match(request("https://google-analytics.com/g/collect", "script")).match, true);
assert.equal(blocker.match(request("https://ad.doubleclick.net/pagead/id", "image")).match, true);
assert.equal(blocker.match(request("https://publisher.example/content.js", "script")).match, false);
process.stdout.write("Privacy checks passed: local paths/schemes rejected; filter diagnostics sanitized; bundled tracker rules match; first-party content allowed.\n");
