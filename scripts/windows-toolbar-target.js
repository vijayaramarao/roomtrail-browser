// SPDX-License-Identifier: GPL-3.0-or-later
const TOOLBAR_URL = "roomtrail://toolbar/index.html";

// Preload exposes the API before deferred renderer.js and its first state IPC.
// Wait for both lists, never for the selection being tested.
const TOOLBAR_READY = `Boolean(window.browserAPI && document.readyState === "complete"
  && document.querySelector("#workspaces [role=tab]")
  && document.querySelector("#tabs [role=tab]"))`;

function isToolbarTarget(target) {
  return target?.type === "page" && target.url === TOOLBAR_URL;
}

function findToolbarTarget(targets) {
  return Array.isArray(targets) ? targets.find(isToolbarTarget) || null : null;
}

module.exports = { TOOLBAR_READY, TOOLBAR_URL, findToolbarTarget, isToolbarTarget };
