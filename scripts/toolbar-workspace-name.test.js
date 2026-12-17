// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const html = fs.readFileSync(path.join(__dirname, "..", "src", "index.html"), "utf8");
const renderer = fs.readFileSync(path.join(__dirname, "..", "src", "renderer.js"), "utf8");

test("toolbar does not use window.prompt, which Electron does not support", () => {
  assert.doesNotMatch(renderer, /\bprompt\s*\(/, "renderer.js should not call prompt()");
});

test("add workspace button controls an inline, bounded name field", () => {
  const button = html.match(/<button id="add-workspace"[^>]*>/)?.[0];
  assert.ok(button, "toolbar should have an add-workspace button");
  assert.match(button, /aria-controls="workspace-name-form"/);
  assert.match(button, /aria-expanded="false"/);
  const form = html.match(/<form id="workspace-name-form"[^>]*>/)?.[0];
  assert.ok(form, "toolbar should have a workspace name form");
  assert.match(form, /\shidden\b/, "name form should start hidden");
  const input = html.match(/<input id="workspace-name"[^>]*>/)?.[0];
  assert.ok(input, "name form should contain a name input");
  assert.match(input, /aria-label="[^"]+"/);
  assert.match(input, /maxlength="32"/);
});

test("workspace name form adds on submit and cancels on Escape", () => {
  assert.match(renderer, /workspaceNameForm\.addEventListener\("submit"[\s\S]*?window\.browserAPI\.addWorkspace\(name\)/);
  assert.match(renderer, /event\.key !== "Escape"[\s\S]*?closeWorkspaceNameForm\(\{ returnFocus: true \}\)/);
  assert.match(renderer, /addWorkspaceButton\.setAttribute\("aria-expanded", "true"\)/);
});
