// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const html = fs.readFileSync(path.join(__dirname, "..", "src", "index.html"), "utf8");
const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");

test("toolbar CSP permits only its packaged external script and stylesheet", () => {
  const policy = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1];
  assert.ok(policy, "toolbar should declare a CSP");
  const directives = new Map(policy.split(";").map(part => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values];
  }));
  for (const directive of [
    "default-src", "base-uri", "form-action", "object-src", "frame-src", "child-src",
    "worker-src", "connect-src", "img-src", "media-src", "font-src", "manifest-src",
    "script-src-attr", "style-src-attr"
  ]) assert.deepEqual(directives.get(directive), ["'none'"], `${directive} should be none`);
  assert.deepEqual(directives.get("script-src"), ["'self'"], "packaged renderer.js should be the only script source");
  assert.deepEqual(directives.get("style-src"), ["'self'"], "packaged style.css should be the only style source");
  assert.equal((html.match(/<script\b/g) || []).length, 1, "toolbar should have one external script element");
  assert.match(html, /<script defer src="renderer\.js"><\/script>/);
  assert.equal((html.match(/<link\b[^>]*rel="stylesheet"/g) || []).length, 1, "toolbar should have one external stylesheet");
  assert.match(html, /<link rel="stylesheet" href="style\.css">/);
  assert.equal((html.match(/<style\b/g) || []).length, 0, "toolbar should not use inline style blocks");
  assert.equal((html.match(/\sstyle=/g) || []).length, 0, "toolbar should not use inline style attributes");
});

test("toolbar application protocol exposes only required UI resources", () => {
  const resources = [...main.matchAll(/^  \["(\/[^"]+)", \["([^"]+)"/gm)].map(match => [match[1], match[2]]);
  assert.deepEqual(resources, [
    ["/index.html", "index.html"],
    ["/renderer.js", "renderer.js"],
    ["/style.css", "style.css"]
  ]);
  assert.match(main, /url\.hostname === "toolbar"[^;]+request\.method === "GET"/);
  assert.match(main, /this\.toolbar\.webContents\.loadURL\(TOOLBAR_URL\)/);
  assert.match(main, /this\.toolbar\.webContents\.setWindowOpenHandler\(\(\) => \(\{ action: "deny" \}\)\)/);
});
