// SPDX-License-Identifier: GPL-3.0-or-later
const TOOLBAR_URL = "roomtrail://toolbar/index.html";

function isToolbarTarget(target) {
  return target?.type === "page" && target.url === TOOLBAR_URL;
}

function findToolbarTarget(targets) {
  return Array.isArray(targets) ? targets.find(isToolbarTarget) || null : null;
}

module.exports = { TOOLBAR_URL, findToolbarTarget, isToolbarTarget };
