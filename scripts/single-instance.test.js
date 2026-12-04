// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { focusExistingWindow, installSingleInstanceGuard } = require("../src/single-instance");

test("quits without registering a handler when another instance owns the profile", () => {
  const events = [];
  const app = {
    requestSingleInstanceLock: () => false,
    quit: () => events.push("quit"),
    on: event => events.push(event)
  };
  assert.equal(installSingleInstanceGuard(app, () => null), false);
  assert.deepEqual(events, ["quit"]);
});

test("registers the second-instance handler after claiming the lock", () => {
  let handler;
  const app = {
    requestSingleInstanceLock: () => true,
    quit: () => assert.fail("the primary instance must not quit"),
    on: (event, listener) => { assert.equal(event, "second-instance"); handler = listener; }
  };
  const calls = [];
  const browserApp = { window: {
    isDestroyed: () => false,
    isMinimized: () => true,
    restore: () => calls.push("restore"),
    show: () => calls.push("show"),
    focus: () => calls.push("focus")
  } };
  assert.equal(installSingleInstanceGuard(app, () => browserApp), true);
  handler();
  assert.deepEqual(calls, ["restore", "show", "focus"]);
});

test("focuses a visible primary window without restoring it", () => {
  const calls = [];
  const browserApp = { window: {
    isDestroyed: () => false,
    isMinimized: () => false,
    restore: () => assert.fail("a visible window must not be restored"),
    show: () => calls.push("show"),
    focus: () => calls.push("focus")
  } };
  assert.equal(focusExistingWindow(browserApp), true);
  assert.deepEqual(calls, ["show", "focus"]);
});

test("does not touch a missing or destroyed primary window", () => {
  assert.equal(focusExistingWindow(null), false);
  assert.equal(focusExistingWindow({ window: { isDestroyed: () => true } }), false);
});
