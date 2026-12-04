// SPDX-License-Identifier: GPL-3.0-or-later
const configuredSessions = new WeakSet();

function denySessionPermissions(ses) {
  if (!ses || configuredSessions.has(ses)) return false;

  ses.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
  ses.setDisplayMediaRequestHandler((_request, callback) => callback({}));
  configuredSessions.add(ses);
  return true;
}

module.exports = { denySessionPermissions };
