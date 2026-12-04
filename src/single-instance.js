// SPDX-License-Identifier: GPL-3.0-or-later

function focusExistingWindow(browserApp) {
  const window = browserApp?.window;
  if (!window || window.isDestroyed()) return false;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  return true;
}

function installSingleInstanceGuard(app, getBrowserApp) {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return false;
  }
  app.on("second-instance", () => focusExistingWindow(getBrowserApp()));
  return true;
}

module.exports = { focusExistingWindow, installSingleInstanceGuard };
