// SPDX-License-Identifier: GPL-3.0-or-later
const { app, BaseWindow, BrowserWindow, WebContentsView, ipcMain, protocol, session } = require("electron");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { ElectronBlocker } = require("@ghostery/adblocker-electron");
const { normalizedURL, isWebURL, isAllowedPageNavigation, isAllowedSubframeNavigation, hostnameOf, sanitizeSavedURL, isWorkspacePartition, safeDownloadFilename, formatFilterDebug, sanitizeNavigationWarning } = require("./navigation");
const { DOWNLOAD_SMOKE_SWITCH, resolveDownloadSmokeHook, validateOwnedDownloadDirectory, decideDownloadSmoke, verifyDownloadFixture, cleanupDownloadArtifacts } = require("./downloads");
const { denySessionPermissions } = require("./permissions");
const { pageURLState, sanitizePageTitle, sanitizePageURL } = require("./page-metadata");
const { MAX_WORKSPACES, loadWorkspaceSettings, normalizeUnprotectedSites, normalizeWorkspaceRecords, sanitizeWorkspaceName, toggleUnprotectedSite, writeWorkspaceSettings } = require("./workspace-records");
const { normalizeWorkspaceIdentities } = require("./workspace-identities");
const { normalizeWorkspacePartitions } = require("./workspace-partitions");
const { installSingleInstanceGuard } = require("./single-instance");
const { hasWorkspaceTabCapacity } = require("./workspace-tabs");

const emitWarning = process.emitWarning.bind(process);
process.emitWarning = (warning, ...args) => {
  const sanitized = sanitizeNavigationWarning(warning);
  return emitWarning(sanitized || warning, ...args);
};

const TOOLBAR_HEIGHT = 158;
const HOME_URL = "about:blank";
const PAGE_ZOOM_FACTORS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const DEFAULT_PAGE_ZOOM_INDEX = PAGE_ZOOM_FACTORS.indexOf(1);
const RENDERER_CRASH_ERROR = "ERR_RENDERER_CRASHED";
const TOOLBAR_SCHEME = "roomtrail";
const TOOLBAR_URL = `${TOOLBAR_SCHEME}://toolbar/index.html`;
const TOOLBAR_RESOURCES = new Map([
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/renderer.js", ["renderer.js", "text/javascript; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]]
]);
protocol.registerSchemesAsPrivileged([{ scheme: TOOLBAR_SCHEME, privileges: { standard: true, secure: true, codeCache: true } }]);
const dataFile = () => path.join(app.getPath("userData"), "workspaces.json");
const newId = () => crypto.randomUUID();
const newWorkspacePartition = () => "persist:space_" + newId().replaceAll("-", "");
const GHOSTERY_IPC_PREFIX = "@ghostery/adblocker/";
const ghosteryIPCHandlersRegistered = new Set();
const WORKSPACE_STORAGE_TYPES = [
  "cookies", "filesystem", "indexdb", "localstorage", "shadercache", "websql", "serviceworkers", "cachestorage"
];

function loadDownloadSmokeHook() {
  const present = app.commandLine.hasSwitch(DOWNLOAD_SMOKE_SWITCH);
  const hook = resolveDownloadSmokeHook({
    present,
    value: present ? app.commandLine.getSwitchValue(DOWNLOAD_SMOKE_SWITCH) : "",
    platform: process.platform,
    isPackaged: app.isPackaged,
    tempDir: os.tmpdir(),
    homeDir: app.getPath("home")
  });
  if (["accept", "cancel"].includes(hook.mode) && !validateOwnedDownloadDirectory(hook)) {
    return { mode: "reject", reason: "unowned-directory" };
  }
  return hook;
}

function registerToolbarProtocol() {
  protocol.handle(TOOLBAR_SCHEME, request => {
    const url = new URL(request.url);
    const allowedRequest = url.hostname === "toolbar" && !url.username && !url.password && !url.port && !url.search && !url.hash && request.method === "GET";
    const resource = allowedRequest ? TOOLBAR_RESOURCES.get(url.pathname) : null;
    if (!resource) {
      return new Response("Not found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" }
      });
    }
    const [filename, contentType] = resource;
    return new Response(fs.readFileSync(path.join(__dirname, filename)), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  });
}

function enableBlockingInSession(blocker, ses) {
  if (!blocker || blocker.isBlockingEnabled(ses)) return;
  // Ghostery installs process-global IPC handlers from every BlockingContext,
  // while Electron permits only one handler per channel. Contexts share this
  // blocker, so keep the first handler for each Ghostery channel and let later
  // contexts finish installing their per-session request hooks and preloads.
  const originalHandle = ipcMain.handle;
  ipcMain.handle = function (channel, listener) {
    if (channel.startsWith(GHOSTERY_IPC_PREFIX) && ghosteryIPCHandlersRegistered.has(channel)) return this;
    const result = originalHandle.call(this, channel, listener);
    if (channel.startsWith(GHOSTERY_IPC_PREFIX)) ghosteryIPCHandlersRegistered.add(channel);
    return result;
  };
  try { blocker.enableBlockingInSession(ses); }
  finally { ipcMain.handle = originalHandle; }
}

function loadBlocker() {
  const lists = ["easylist.txt", "easyprivacy.txt"].map(name =>
    fs.readFileSync(path.join(__dirname, "filters", name), "utf8")
  );
  return ElectronBlocker.parse(lists.join("\n"));
}

function loadWorkspaces() {
  try {
    const parsed = loadWorkspaceSettings(dataFile());
    const list = Array.isArray(parsed) ? parsed : parsed.workspaces;
    const savedActiveWorkspaceId = Array.isArray(parsed) ? "" : parsed.activeWorkspaceId;
    const records = normalizeWorkspaceRecords(list, savedActiveWorkspaceId);
    const valid = records.workspaces.map(w => ({
      ...w,
      unprotectedSites: normalizeUnprotectedSites(w.unprotectedSites),
      restoreTabs: w.restoreTabs === true,
      savedTabs: w.restoreTabs === true && Array.isArray(w.savedTabs) ? w.savedTabs.map(sanitizeSavedURL).filter(Boolean).slice(0, 50) : [],
      selectedTab: Number.isInteger(w.selectedTab) && w.selectedTab >= 0 ? w.selectedTab : 0
    }));
    if (valid.length) {
      const identified = normalizeWorkspaceIdentities(valid, savedActiveWorkspaceId, newId);
      const partitioned = normalizeWorkspacePartitions(identified.workspaces, newWorkspacePartition);
      const normalized = { activeWorkspaceId: identified.activeWorkspaceId, workspaces: partitioned.workspaces };
      const needsRewrite = Array.isArray(parsed) || records.changed || identified.changed || partitioned.changed || JSON.stringify(parsed) !== JSON.stringify(normalized);
      if (needsRewrite) {
        // Rewrite legacy/current settings immediately so sensitive URL components
        // do not remain on disk until a later user action happens to save state.
        try { saveWorkspaces(normalized.workspaces, normalized.activeWorkspaceId); }
        catch { console.error("[roomtrail] Could not rewrite repaired workspace settings; identifier/partition repairs or sanitized URLs may not persist until a later save or restart."); }
      }
      return normalized;
    }
  } catch (error) {
    if (error?.code !== "ENOENT") {
      const reason = error?.code === "ERR_ROOMTRAIL_WORKSPACE_SETTINGS_TOO_LARGE" ? "oversized"
        : error?.code === "ERR_ROOMTRAIL_WORKSPACE_SETTINGS_INVALID_UTF8" ? "invalid-utf8"
          : error instanceof SyntaxError ? "invalid-json" : "unreadable";
      console.error(`[roomtrail] Workspace settings are ${reason}; replacing the configuration with defaults without deleting Chromium partition data.`);
    }
  }
  const defaults = [
    { id: newId(), name: "Workspace 1", partition: newWorkspacePartition(), unprotectedSites: [] },
    { id: newId(), name: "Workspace 2", partition: newWorkspacePartition(), unprotectedSites: [] }
  ];
  saveWorkspaces(defaults, defaults[0].id);
  return { workspaces: defaults, activeWorkspaceId: defaults[0].id };
}
function saveWorkspaces(list, activeWorkspaceId) {
  const workspaces = normalizeWorkspaceRecords(list, activeWorkspaceId).workspaces;
  writeWorkspaceSettings(dataFile(), { activeWorkspaceId, workspaces });
}
class BrowserApp {
  constructor() {
    const stored = loadWorkspaces();
    this.workspaces = stored.workspaces;
    this.activeWorkspaceId = stored.activeWorkspaceId;
    this.tabs = [];
    this.activeTabId = null;
    this.downloadSessions = new Set();
    this.clearingWorkspaceIds = new Set();
    this.toolbarRecoveryAttempted = false;
    this.downloadSmokeHook = loadDownloadSmokeHook();
    this.legalWindow = null;
    this.window = new BaseWindow({
      width: 1320, height: 860, minWidth: 760, minHeight: 540,
      title: "Roomtrail", backgroundColor: "#10120f"
    });
    this.toolbar = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        contextIsolation: true, nodeIntegration: false, sandbox: true,
        webviewTag: false, allowRunningInsecureContent: false
      }
    });
    this.window.contentView.addChildView(this.toolbar);
    this.toolbar.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    this.toolbar.webContents.on("will-navigate", (event, url) => {
      if (url !== TOOLBAR_URL) event.preventDefault();
    });
    this.toolbar.webContents.on("before-input-event", (event, input) => {
      this.handlePageZoomShortcut(event, input);
    });
    this.toolbar.webContents.on("render-process-gone", (_event, details) => {
      this.recoverToolbarAfterCrash(details);
    });
    this.toolbar.webContents.loadURL(TOOLBAR_URL).then(() => this.window.show());
    this.window.on("resize", () => this.layout());
    this.window.on("closed", () => { this.dispose(); if (browserApp === this) browserApp = null; });
    this.restoreWorkspace(this.activeWorkspace());
    this.layout();
  }
  activeWorkspace() { return this.workspaces.find(w => w.id === this.activeWorkspaceId); }
  visibleTabs() { return this.tabs.filter(t => t.workspaceId === this.activeWorkspaceId); }
  activeTab() { return this.tabs.find(t => t.id === this.activeTabId); }
  tabURL(tab) {
    if (!tab) return "";
    try { return tab.view.webContents.getURL() || tab.lastUrl || HOME_URL; }
    catch { return tab.lastUrl || HOME_URL; }
  }
  tabTitle(tab) {
    try { return sanitizePageTitle(tab?.view.webContents.getTitle()); }
    catch { return ""; }
  }
  tabLoading(tab) {
    try { return Boolean(tab?.view.webContents.isLoading()); }
    catch { return false; }
  }
  tabCanGo(tab, direction) {
    try { return direction === "back" ? tab.view.webContents.navigationHistory.canGoBack() : tab.view.webContents.navigationHistory.canGoForward(); }
    catch { return false; }
  }
  tabZoomPercent(tab) {
    try { return Math.round(tab.view.webContents.getZoomFactor() * 100); }
    catch { return 100; }
  }
  sendSmokeKeyboardShortcut(target, shortcut) {
    if (!app.commandLine.hasSwitch("roomtrail-smoke-input")) return false;
    const contents = target === "toolbar" ? this.toolbar.webContents : target === "page" ? this.activeTab()?.view.webContents : null;
    const keyCode = { zoomIn: "+", zoomOut: "-", zoomReset: "0" }[shortcut];
    if (!contents || contents.isDestroyed() || !keyCode) return false;
    const modifiers = shortcut === "zoomIn" ? ["control", "shift"] : ["control"];
    contents.focus();
    contents.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    contents.sendInputEvent({ type: "keyUp", keyCode, modifiers });
    return true;
  }
  handlePageZoomShortcut(event, input) {
    if (input.type !== "keyDown" || !(input.control || input.meta) || input.alt) return false;
    const key = input.key.toLowerCase();
    const code = input.code;
    let change = 0;
    if (key === "+" || key === "=" || code === "NumpadAdd") change = 1;
    else if (key === "-" || code === "NumpadSubtract") change = -1;
    else if (key !== "0" && code !== "Numpad0") return false;
    event.preventDefault();
    const tab = this.activeTab();
    if (!tab || tab.view.webContents.isDestroyed()) return true;
    const currentFactor = tab.view.webContents.getZoomFactor();
    const currentIndex = PAGE_ZOOM_FACTORS.reduce((nearest, factor, index) =>
      Math.abs(factor - currentFactor) < Math.abs(PAGE_ZOOM_FACTORS[nearest] - currentFactor) ? index : nearest, DEFAULT_PAGE_ZOOM_INDEX);
    const nextIndex = change === 0
      ? DEFAULT_PAGE_ZOOM_INDEX
      : Math.max(0, Math.min(PAGE_ZOOM_FACTORS.length - 1, currentIndex + change));
    tab.view.webContents.setZoomFactor(PAGE_ZOOM_FACTORS[nextIndex]);
    this.sendState();
    return true;
  }
  saveState() {
    for (const workspace of this.workspaces) {
      if (!workspace.restoreTabs) { workspace.savedTabs = []; workspace.selectedTab = 0; continue; }
      const tabs = this.tabs.filter(tab => tab.workspaceId === workspace.id);
      workspace.savedTabs = tabs.map(tab => sanitizeSavedURL(this.tabURL(tab)) || sanitizeSavedURL(tab.pendingUrl)).filter(Boolean).slice(0, 50);
      const selected = tabs.findIndex(tab => tab.id === (workspace.id === this.activeWorkspaceId ? this.activeTabId : workspace.lastActiveTabId));
      workspace.selectedTab = selected >= 0 ? selected : Math.min(workspace.selectedTab || 0, Math.max(0, tabs.length - 1));
    }
    saveWorkspaces(this.workspaces, this.activeWorkspaceId);
  }
  markTabForDestruction(tab) {
    tab.intentionalDestruction = true;
  }
  recoverToolbarAfterCrash(details) {
    if (details?.reason === "clean-exit" || this.toolbarRecoveryAttempted
      || !this.window || this.window.isDestroyed() || this.toolbar.webContents.isDestroyed()) return false;
    this.toolbarRecoveryAttempted = true;
    this.toolbar.webContents.loadURL(TOOLBAR_URL).then(() => {
      this.layout();
      this.sendState();
    }).catch(() => console.error("Roomtrail could not recover the toolbar renderer."));
    return true;
  }
  crashActivePageForSmoke() {
    const tab = this.activeTab();
    if (!tab || tab.view.webContents.isDestroyed()) return false;
    tab.view.webContents.forcefullyCrashRenderer();
    return true;
  }
  crashToolbarForSmoke() {
    if (this.toolbar.webContents.isDestroyed()) return false;
    setImmediate(() => {
      if (!this.toolbar.webContents.isDestroyed()) this.toolbar.webContents.forcefullyCrashRenderer();
    });
    return true;
  }
  exitMainForSmoke() {
    setImmediate(() => process.exit(86));
    return true;
  }
  reloadActiveTab() {
    const tab = this.activeTab();
    if (!tab || tab.view.webContents.isDestroyed()) return false;
    try {
      tab.view.webContents.reload();
      return true;
    } catch {
      return false;
    }
  }
  async restoreWorkspace(workspace) {
    const urls = workspace.restoreTabs ? workspace.savedTabs : [];
    const selected = Math.min(workspace.selectedTab || 0, Math.max(0, urls.length - 1));
    if (!urls.length) { await this.createTab(HOME_URL); return; }
    for (let i = 0; i < urls.length; i++) await this.createTab(i === selected ? urls[i] : HOME_URL, { activate: i === selected, pendingUrl: i === selected ? "" : urls[i] });
  }
  async selectTab(tab) {
    if (!tab) return;
    this.activeTabId = tab.id;
    this.activeWorkspace().lastActiveTabId = tab.id;
    if (tab.pendingUrl) { const url = tab.pendingUrl; tab.pendingUrl = ""; try { await tab.view.webContents.loadURL(url); } catch {} }
    if (this.activeWorkspace().restoreTabs) this.saveState();
  }
  setRestoreTabs(enabled) {
    const workspace = this.activeWorkspace();
    if (!workspace) return;
    workspace.restoreTabs = enabled === true;
    if (!workspace.restoreTabs) { workspace.savedTabs = []; workspace.selectedTab = 0; }
    else this.saveState();
    saveWorkspaces(this.workspaces, this.activeWorkspaceId);
    this.sendState();
  }
  isSiteFilteringPaused(contentsId, fallbackUrl = "") {
    const tab = this.tabs.find(item => item.view.webContents.id === contentsId);
    if (!tab) return false;
    const workspace = this.workspaces.find(item => item.id === tab.workspaceId);
    const site = hostnameOf(tab.view.webContents.getURL()) || hostnameOf(fallbackUrl);
    return Boolean(site && workspace?.unprotectedSites.includes(site));
  }
  toggleSiteFiltering() {
    const tab = this.activeTab();
    const workspace = this.activeWorkspace();
    const site = hostnameOf(tab?.view.webContents.getURL());
    if (!tab || !workspace || !site || !blocker) return false;
    const updatedSites = toggleUnprotectedSite(workspace.unprotectedSites, site);
    if (!updatedSites) return false;
    workspace.unprotectedSites = updatedSites;
    saveWorkspaces(this.workspaces, this.activeWorkspaceId);
    this.sendState();
    tab.view.webContents.reload();
    return true;
  }
  openLegal() {
    if (this.legalWindow && !this.legalWindow.isDestroyed()) {
      this.legalWindow.focus();
      return;
    }
    const appRoot = app.getAppPath();
    const read = name => {
      try { return fs.readFileSync(path.join(appRoot, name), "utf8"); }
      catch { return `Unable to load ${name} from this build.`; }
    };
    const escape = value => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    let runtimeLicenses = "";
    try {
      runtimeLicenses = fs.readdirSync(path.join(appRoot, "licenses", "runtime"))
        .filter(name => name.endsWith(".txt"))
        .sort()
        .map(name => `<details><summary>${escape(name)}</summary><pre>${escape(read(path.join("licenses", "runtime", name)))}</pre></details>`)
        .join("");
    } catch { runtimeLicenses = "Runtime license files are unavailable in this build."; }
    const chromiumCreditsURL = pathToFileURL(path.join(appRoot, "licenses", "Electron-LICENSES.chromium.html")).href;
    const copyright = "Copyright © 2026 Vijaya Ramarao Bandla and contributors.";
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <meta name="viewport" content="width=device-width">
  <title>Roomtrail legal notices</title>
  <style>
    body{margin:0;padding:28px;background:#11130f;color:#eff1e8;font:15px/1.55 system-ui,sans-serif}
    main{max-width:900px;margin:auto}h1,h2{color:#d5fb70}
    details{margin:14px 0;padding:12px;border:1px solid #30352c;border-radius:8px;background:#171a15}
    summary{cursor:pointer;color:#d5fb70;font-weight:650}
    pre{max-height:55vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:#0c0e0b;padding:14px;border-radius:6px;font:12px/1.5 ui-monospace,monospace}
    a{color:#d5fb70}
  </style>
</head>
<body>
  <main>
    <h1>About Roomtrail</h1>
    <p>Project publisher: Roomtrail.org</p>
    <p>${escape(copyright)} Individual contributors retain copyright in their own original contributions.</p>
    <p>Roomtrail is free software licensed under GNU GPL version 3 or (at your option) any later version. You may convey and modify it under those terms. The software is provided without warranty to the extent permitted by law.</p>
    <p>This build has no app analytics, account, or sync service; websites and search providers still receive ordinary connection information.</p>
    <details><summary>Read the full GNU GPL-3.0-or-later license</summary><pre>${escape(read("LICENSE"))}</pre></details>
    <details><summary>Read project and third-party notices</summary><pre>${escape(read("THIRD_PARTY_NOTICES.md"))}</pre></details>
    <details><summary>Read the complete dependency attribution manifest</summary><pre>${escape(read("DEPENDENCY_ATTRIBUTIONS.md"))}</pre></details>
    <details><summary>Read runtime package license texts</summary>${runtimeLicenses}</details>
    <details><summary>Read NSIS installer license matrix</summary><pre>${escape(read("licenses/NSIS-LICENSES.wiki"))}</pre></details>
    <p><a href="${escape(chromiumCreditsURL)}">Open Electron/Chromium component credits</a></p>
    <details><summary>Privacy and data-flow notes</summary><pre>${escape(read("PRIVACY.md"))}</pre></details>
  </main>
</body>
</html>`;
    const win = new BrowserWindow({
      parent: this.window,
      width: 820, height: 760, minWidth: 560, minHeight: 480,
      title: "Roomtrail — About and legal notices",
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false }
    });
    this.legalWindow = win;
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event, url) => {
      if (!url.startsWith("data:text/html") && url !== chromiumCreditsURL) event.preventDefault();
    });
    win.on("closed", () => { if (this.legalWindow === win) this.legalWindow = null; });
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => win.close());
  }
  state() {
    const active = this.activeTab();
    const activeTabUrl = this.tabURL(active);
    const activeFullUrl = activeTabUrl === HOME_URL ? "" : activeTabUrl;
    const activeUrlState = pageURLState(activeFullUrl);
    return {
      workspaces: this.workspaces.map(({ id, name, restoreTabs }) => ({ id, name, restoreTabs: restoreTabs === true })),
      activeWorkspaceId: this.activeWorkspaceId,
      tabs: this.visibleTabs().map(t => {
        const fullUrl = this.tabURL(t);
        return {
          id: t.id,
          title: this.tabTitle(t) || "New tab",
          url: fullUrl === HOME_URL ? "" : sanitizePageURL(fullUrl),
          loading: this.tabLoading(t),
          canGoBack: this.tabCanGo(t, "back"),
          canGoForward: this.tabCanGo(t, "forward"),
          active: t.id === this.activeTabId
        };
      }),
      activeUrl: activeUrlState.url,
      activeUrlTruncated: activeUrlState.truncated,
      activeTitle: this.tabTitle(active),
      activeHostname: hostnameOf(activeTabUrl),
      protectionEnabled: Boolean(blocker),
      siteFilteringPaused: Boolean(active && this.activeWorkspace()?.unprotectedSites.includes(hostnameOf(activeTabUrl))),
      activeError: active?.error || "",
      pageZoomPercent: active ? this.tabZoomPercent(active) : 100
    };
  }
  sendState() {
    if (this.toolbar && !this.toolbar.webContents.isDestroyed()) {
      this.toolbar.webContents.send("browser:state", this.state());
    }
  }
  layout() {
    if (!this.window || this.window.isDestroyed()) return;
    const { width, height } = this.window.getContentBounds();
    this.toolbar.setBounds({ x: 0, y: 0, width, height: TOOLBAR_HEIGHT });
    for (const tab of this.tabs) {
      const active = tab.id === this.activeTabId && tab.workspaceId === this.activeWorkspaceId;
      tab.view.setBounds(active
        ? { x: 0, y: TOOLBAR_HEIGHT, width, height: Math.max(100, height - TOOLBAR_HEIGHT) }
        : { x: 0, y: TOOLBAR_HEIGHT, width: 0, height: 0 });
    }
  }
  async createTab(target = HOME_URL, { activate = true, pendingUrl = "" } = {}) {
    const workspace = this.activeWorkspace();
    if (!workspace || this.clearingWorkspaceIds.has(workspace.id)
      || !hasWorkspaceTabCapacity(this.tabs, workspace.id)) return null;
    const view = new WebContentsView({
      webPreferences: {
        partition: workspace.partition,
        contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
        webviewTag: false, allowRunningInsecureContent: false
      }
    });
    const tab = { id: newId(), workspaceId: workspace.id, view, error: "", pendingUrl, lastUrl: normalizedURL(target) || HOME_URL, intentionalDestruction: false };
    this.tabs.push(tab);
    this.window.contentView.addChildView(view);
    view.webContents.setWindowOpenHandler(({ url }) => {
      if (isWebURL(url)) this.createTab(url);
      return { action: "deny" };
    });
    view.webContents.on("before-input-event", (event, input) => {
      if (this.handlePageZoomShortcut(event, input)) return;
      if (input.type !== "keyDown" || !(input.control || input.meta)) return;
      const key = input.key.toLowerCase();
      if (key === "l") { event.preventDefault(); this.toolbar.webContents.focus(); this.toolbar.webContents.send("browser:focus-address"); }
      else if (key === "t") { event.preventDefault(); this.createTab(HOME_URL); }
      else if (key === "w") { event.preventDefault(); this.closeTab(tab.id); }
      else if (key === "r") { event.preventDefault(); this.reloadActiveTab(); }
    });
    const enforcePageNavigationPolicy = (event, details, _isInPlace, legacyIsMainFrame) => {
      const legacyEvent = typeof details === "string";
      const url = legacyEvent ? details : details?.url;
      const isMainFrame = legacyEvent ? legacyIsMainFrame !== false : details?.isMainFrame !== false;
      if (isMainFrame ? isAllowedPageNavigation(url) : isAllowedSubframeNavigation(url)) return;
      event.preventDefault();
      if (isMainFrame) {
        tab.error = "ERR_UNSUPPORTED_SCHEME";
        this.sendState();
      }
    };
    view.webContents.on("will-frame-navigate", enforcePageNavigationPolicy);
    view.webContents.on("will-navigate", enforcePageNavigationPolicy);
    view.webContents.on("will-redirect", enforcePageNavigationPolicy);
    view.webContents.on("did-start-navigation", (_event, _url, _inPlace, isMainFrame) => {
      if (!isMainFrame) return;
      tab.error = "";
      this.sendState();
    });
    view.webContents.on("did-fail-load", (_event, errorCode, errorDescription, _url, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      tab.error = /^ERR_[A-Z0-9_]+$/.test(errorDescription) ? errorDescription : "ERR_LOAD_FAILED";
      this.sendState();
    });
    view.webContents.on("did-navigate", (_event, url) => { tab.lastUrl = url; });
    view.webContents.on("did-navigate-in-page", (_event, url) => { tab.lastUrl = url; });
    view.webContents.on("render-process-gone", (_event, details) => {
      if (tab.intentionalDestruction || details?.reason === "clean-exit" || !this.tabs.includes(tab)) return;
      tab.error = RENDERER_CRASH_ERROR;
      this.saveState();
      this.sendState();
    });
    for (const event of ["did-navigate", "did-navigate-in-page", "page-title-updated", "did-start-loading", "did-stop-loading"]) {
      view.webContents.on(event, () => {
        if (workspace.restoreTabs && (event === "did-navigate" || event === "did-navigate-in-page")) this.saveState();
        this.sendState();
      });
    }
    const ses = session.fromPartition(workspace.partition);
    enableBlockingInSession(blocker, ses);
    denySessionPermissions(ses);
    if (!this.downloadSessions.has(ses)) {
      this.downloadSessions.add(ses);
      ses.on("will-download", (_event, item) => {
        const filename = safeDownloadFilename(item.getFilename());
        let smoke = decideDownloadSmoke(this.downloadSmokeHook, item.getURLChain());
        if (["accept", "cancel"].includes(smoke.mode) && !validateOwnedDownloadDirectory(smoke)) {
          smoke = { mode: "reject", reason: "unowned-directory" };
        }
        if (smoke.mode !== "normal") {
          // A resumable interruption can emit updated without a terminal done.
          // Only the smoke hook abandons it; leave normal downloads untouched.
          let finished = false;
          if (smoke.mode === "accept") item.on("updated", (_event, state) => {
            if (state !== "interrupted") return;
            console.log("[roomtrail-download-smoke] updated=interrupted");
            setImmediate(() => {
              if (!finished && item.getState() === "interrupted") item.cancel();
            });
          });
          item.once("done", (_doneEvent, state) => {
            finished = true;
            const validFixture = state === "completed" && smoke.mode === "accept"
              && verifyDownloadFixture(smoke.destination, smoke.expectedBytes, smoke.expectedSha256);
            if (!validFixture) cleanupDownloadArtifacts(smoke.destination);
            console.log(`[roomtrail-download-smoke] decision=${smoke.mode} state=${validFixture ? state : state === "completed" ? "invalid" : state}`);
          });
          console.log(`[roomtrail-download-smoke] decision=${smoke.mode} state=selected reason=${smoke.reason || "none"}`);
          if (smoke.mode === "accept") item.setSavePath(smoke.destination);
          else { cleanupDownloadArtifacts(smoke.destination); item.cancel(); }
          return;
        }
        item.setSaveDialogOptions({
          title: "Save download",
          buttonLabel: "Save",
          defaultPath: path.join(app.getPath("downloads"), filename)
        });
      });
    }
    if (activate) { this.activeTabId = tab.id; workspace.lastActiveTabId = tab.id; }
    this.layout();
    const destination = normalizedURL(target);
    if (activate && destination && destination !== HOME_URL) {
      try { await view.webContents.loadURL(destination); } catch {}
    }
    if (workspace.restoreTabs) this.saveState();
    this.sendState();
    return tab;
  }
  async navigate(value) {
    const tab = this.activeTab();
    const destination = normalizedURL(value);
    if (!tab || !destination) return false;
    try { await tab.view.webContents.loadURL(destination); } catch {}
    return true;
  }
  async addWorkspace(name) {
    const clean = sanitizeWorkspaceName(name);
    if (!clean || this.workspaces.length >= MAX_WORKSPACES) return;
    const workspace = { id: newId(), name: clean, partition: newWorkspacePartition(), unprotectedSites: [], restoreTabs: false, savedTabs: [], selectedTab: 0 };
    this.workspaces.push(workspace);
    this.activeWorkspaceId = workspace.id;
    saveWorkspaces(this.workspaces, this.activeWorkspaceId);
    await this.createTab(HOME_URL);
    this.sendState();
  }
  async switchWorkspace(id) {
    if (this.clearingWorkspaceIds.has(id) || !this.workspaces.some(w => w.id === id)) return false;
    const previous = this.activeWorkspace();
    if (previous) previous.lastActiveTabId = this.activeTabId;
    this.activeWorkspaceId = id;
    const tabs = this.visibleTabs();
    if (tabs.length) {
      const selected = tabs.find(t => t.id === this.activeWorkspace().lastActiveTabId) || tabs[0];
      await this.selectTab(selected);
    } else await this.restoreWorkspace(this.activeWorkspace());
    this.layout();
    this.saveState();
    this.sendState();
    return true;
  }
  async closeTab(id = this.activeTabId) {
    const i = this.tabs.findIndex(t => t.id === id && t.workspaceId === this.activeWorkspaceId);
    if (i < 0) return;
    const [tab] = this.tabs.splice(i, 1);
    this.markTabForDestruction(tab);
    this.window.contentView.removeChildView(tab.view);
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.destroy();
    const rest = this.visibleTabs();
    if (!rest.length) await this.createTab(HOME_URL);
    else if (this.activeTabId === id) this.activeTabId = rest[Math.min(i, rest.length - 1)].id;
    this.activeWorkspace().lastActiveTabId = this.activeTabId;
    this.layout();
    if (this.activeWorkspace().restoreTabs) this.saveState();
    this.sendState();
  }
  async endWorkspace() {
    const workspace = this.activeWorkspace();
    if (!workspace || this.clearingWorkspaceIds.has(workspace.id)
      || !isWorkspacePartition(workspace.partition)
      || this.workspaces.some(item => item !== workspace && item.partition === workspace.partition)) return false;
    this.clearingWorkspaceIds.add(workspace.id);
    let cleared = false;
    try {
      const closing = this.tabs.filter(t => t.workspaceId === workspace.id);
      this.tabs = this.tabs.filter(t => t.workspaceId !== workspace.id);
      for (const tab of closing) {
        this.markTabForDestruction(tab);
        this.window.contentView.removeChildView(tab.view);
        if (!tab.view.webContents.isDestroyed()) tab.view.webContents.destroy();
      }
      workspace.savedTabs = [];
      workspace.selectedTab = 0;
      saveWorkspaces(this.workspaces, this.activeWorkspaceId);
      this.sendState();
      const ses = session.fromPartition(workspace.partition);
      await ses.clearStorageData({ storages: WORKSPACE_STORAGE_TYPES });
      await ses.clearCache();
      cleared = true;
    } catch {
      console.error("Roomtrail could not clear workspace data.");
    } finally {
      this.clearingWorkspaceIds.delete(workspace.id);
      if (this.activeWorkspaceId === workspace.id && !this.visibleTabs().length) await this.createTab(HOME_URL);
      this.saveState();
      this.sendState();
    }
    return cleared;
  }
  dispose() {
    this.saveState();
    for (const tab of this.tabs) {
      this.markTabForDestruction(tab);
      if (!tab.view.webContents.isDestroyed()) tab.view.webContents.destroy();
    }
    this.tabs = [];
  }
}

let browserApp = null;
let blocker = null;

function installSiteFilteringOverrides() {
  if (!blocker) return;
  const onBeforeRequest = blocker.onBeforeRequest.bind(blocker);
  blocker.onBeforeRequest = (details, callback) => {
    const contentsId = details.webContentsId ?? details.webContents?.id;
    const paused = browserApp?.isSiteFilteringPaused(contentsId, details.url) || false;
    if (app.commandLine.hasSwitch("roomtrail-filter-debug")) {
      console.log(formatFilterDebug(details, contentsId, paused));
    }
    if (paused) return callback({ cancel: false });
    onBeforeRequest(details, callback);
  };
  const onHeadersReceived = blocker.onHeadersReceived.bind(blocker);
  blocker.onHeadersReceived = (details, callback) => {
    if (browserApp?.isSiteFilteringPaused(details.webContentsId ?? details.webContents?.id, details.url)) return callback({ cancel: false });
    onHeadersReceived(details, callback);
  };
  const onInjectCosmeticFilters = blocker.onInjectCosmeticFilters.bind(blocker);
  blocker.onInjectCosmeticFilters = (event, url, message) => {
    if (browserApp?.isSiteFilteringPaused(event.sender.id, url)) return Promise.resolve();
    return onInjectCosmeticFilters(event, url, message);
  };
}

function fromToolbar(event) {
  return browserApp && event.sender === browserApp.toolbar.webContents && event.senderFrame === event.sender.mainFrame;
}
function registerIPC() {
  ipcMain.handle("browser:state", event => fromToolbar(event) ? browserApp.state() : null);
  ipcMain.handle("browser:smoke-keyboard-shortcut", (event, target, shortcut) =>
    fromToolbar(event) && browserApp.sendSmokeKeyboardShortcut(target, shortcut));
  if (app.commandLine.hasSwitch("roomtrail-smoke-renderer-crash")) {
    ipcMain.handle("browser:smoke-crash-active-page", event =>
      fromToolbar(event) && browserApp.crashActivePageForSmoke());
    ipcMain.handle("browser:smoke-crash-toolbar", event =>
      fromToolbar(event) && browserApp.crashToolbarForSmoke());
  }
  if (app.commandLine.hasSwitch("roomtrail-smoke-main-exit")) {
    ipcMain.handle("browser:smoke-exit-main", event =>
      fromToolbar(event) && browserApp.exitMainForSmoke());
  }
  ipcMain.handle("browser:open-legal", event => fromToolbar(event) && browserApp.openLegal());
  ipcMain.handle("browser:navigate", (event, value) => fromToolbar(event) && browserApp.navigate(value));
  ipcMain.handle("browser:new-tab", async (event, value) => {
    if (!fromToolbar(event)) return;
    await browserApp.createTab(value || HOME_URL);
  });
  ipcMain.handle("browser:close-tab", (event, id) => fromToolbar(event) && browserApp.closeTab(id));
  ipcMain.handle("browser:activate-tab", async (event, id) => {
    if (!fromToolbar(event) || !browserApp.visibleTabs().some(t => t.id === id)) return;
    await browserApp.selectTab(browserApp.tabs.find(t => t.id === id));
    browserApp.layout(); browserApp.sendState();
  });
  ipcMain.handle("browser:workspace", (event, id) => fromToolbar(event) && browserApp.switchWorkspace(id));
  ipcMain.handle("browser:add-workspace", (event, name) => fromToolbar(event) && browserApp.addWorkspace(name));
  ipcMain.handle("browser:back", event => {
    if (!fromToolbar(event)) return;
    const t = browserApp.activeTab(); if (t?.view.webContents.navigationHistory.canGoBack()) t.view.webContents.navigationHistory.goBack();
  });
  ipcMain.handle("browser:forward", event => {
    if (!fromToolbar(event)) return;
    const t = browserApp.activeTab(); if (t?.view.webContents.navigationHistory.canGoForward()) t.view.webContents.navigationHistory.goForward();
  });
  ipcMain.handle("browser:reload", event => fromToolbar(event) && browserApp.reloadActiveTab());
  ipcMain.handle("browser:toggle-site-filtering", event => fromToolbar(event) && browserApp.toggleSiteFiltering());
  ipcMain.handle("browser:end-workspace", event => fromToolbar(event) && browserApp.endWorkspace());
  ipcMain.handle("browser:restore-tabs", (event, enabled) => fromToolbar(event) && browserApp.setRestoreTabs(enabled));
}
if (installSingleInstanceGuard(app, () => browserApp)) {
  app.whenReady().then(() => {
    registerToolbarProtocol();
    try { blocker = loadBlocker(); installSiteFilteringOverrides(); }
    catch (error) { console.error("Roomtrail content filtering could not be initialized:", error.message); }
    registerIPC();
    browserApp = new BrowserApp();
  });
  app.on("before-quit", () => browserApp?.saveState());
  app.on("activate", () => { if (!browserApp) browserApp = new BrowserApp(); });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}

