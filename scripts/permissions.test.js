// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { denySessionPermissions } = require("../src/permissions");

function fakeSession() {
  const handlers = {};
  const calls = [];
  return {
    handlers,
    calls,
    setPermissionRequestHandler(handler) { calls.push("request"); handlers.request = handler; },
    setPermissionCheckHandler(handler) { calls.push("check"); handlers.check = handler; },
    setDevicePermissionHandler(handler) { calls.push("device"); handlers.device = handler; },
    setDisplayMediaRequestHandler(handler) { calls.push("display"); handlers.display = handler; }
  };
}

test("denySessionPermissions denies every configured Electron permission path", () => {
  const ses = fakeSession();
  assert.equal(denySessionPermissions(ses), true);
  assert.deepEqual(ses.calls, ["request", "check", "device", "display"]);

  let requested;
  ses.handlers.request({}, "geolocation", decision => { requested = decision; });
  assert.equal(requested, false);
  assert.equal(ses.handlers.check({}, "notifications", "https://example.test"), false);
  assert.equal(ses.handlers.device({ deviceType: "usb", origin: "https://example.test" }), false);

  let displaySelection;
  ses.handlers.display({ securityOrigin: "https://example.test" }, selection => { displaySelection = selection; });
  assert.deepEqual(displaySelection, {});
});

test("denySessionPermissions configures each persistent session only once", () => {
  const first = fakeSession();
  const second = fakeSession();
  assert.equal(denySessionPermissions(first), true);
  assert.equal(denySessionPermissions(first), false);
  assert.equal(denySessionPermissions(second), true);
  assert.equal(first.calls.length, 4);
  assert.equal(second.calls.length, 4);
});
