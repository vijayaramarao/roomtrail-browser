const { app, BaseWindow, WebContentsView, ipcMain, session } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { ElectronBlocker } = require("@ghostery/adblocker-electron");

const TOOLBAR_HEIGHT = 132;
const HOME_URL = "about:blank";
const SEARCH_URL = "https://duckduckgo.com/?q=";
const dataFile = () => path.join(app.getPath("userData"), "workspaces.json");
const newId = () => crypto.randomUUID();

function loadBlocker() {
  const lists = ["easylist.txt", "easyprivacy.txt"].map(name =>
    fs.readFileSync(path.join(__dirname, "filters", name), "utf8")
  );
  return ElectronBlocker.parse(lists.join("\n"));
}

function loadWorkspaces() {
  try {
    const parsed = JSON.parse(fs.readFileSync(dataFile(), "utf8"));
    const valid = Array.isArray(parsed) ? parsed.filter(w => typeof w?.id === "string" && typeof w?.name === "string" && typeof w?.partition === "string").map(w => ({
      ...w,
      unprotectedSites: Array.isArray(w.unprotectedSites) ? w.unprotectedSites.filter(host => typeof host === "string" && host.length <= 253).map(host => host.toLowerCase()) : []
    })) : [];
    if (valid.length) return valid;
  } catch {}
  const defaults = [
    { id: newId(), name: "Workspace 1", partition: "persist:space_" + newId().replaceAll("-", ""), unprotectedSites: [] },
    { id: newId(), name: "Workspace 2", partition: "persist:space_" + newId().replaceAll("-", ""), unprotectedSites: [] }
  ];
  saveWorkspaces(defaults);
  return defaults;
}
function saveWorkspaces(list) {
  fs.mkdirSync(path.dirname(dataFile()), { recursive: true });
  fs.writeFileSync(dataFile(), JSON.stringify(list, null, 2), { mode: 0o600 });
}
function normalizedURL(value) {
  const input = String(value || "").trim();
  if (!input || input === HOME_URL) return HOME_URL;
  if (/^(?:[\\/]|\.{1,2}[\\/]|~[\\/]|[a-z]:[\\/]|\\\\)/i.test(input)) return null;
  try {
    const parsed = new URL(input);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
  } catch {}
  if (/^[a-z0-9.-]+(?::\d+)?(?:\/[^\s]*)?$/i.test(input) && input.includes(".")) {
    try { return new URL("https://" + input).href; } catch {}
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(input)) return null;
  return SEARCH_URL + encodeURIComponent(input);
}
function isWebURL(value) {
  try { const protocol = new URL(value).protocol; return protocol === "https:" || protocol === "http:"; }
  catch { return false; }
}
function hostnameOf(value) {
  try { return isWebURL(value) ? new URL(value).hostname.toLowerCase().replace(/\.$/, "") : ""; }
  catch { return ""; }
}

class BrowserApp {
  constructor() {
    this.workspaces = loadWorkspaces();
    this.activeWorkspaceId = this.workspaces[0].id;
    this.tabs = [];
    this.activeTabId = null;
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
    this.toolbar.webContents.loadFile(path.join(__dirname, "index.html")).then(() => this.window.show());
    this.window.on("resize", () => this.layout());
    this.window.on("closed", () => { this.dispose(); if (browserApp === this) browserApp = null; });
    this.createTab(HOME_URL);
    this.layout();
  }
  activeWorkspace() { return this.workspaces.find(w => w.id === this.activeWorkspaceId); }
  visibleTabs() { return this.tabs.filter(t => t.workspaceId === this.activeWorkspaceId); }
  activeTab() { return this.tabs.find(t => t.id === this.activeTabId); }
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
    if (!tab || !workspace || !site || !blocker) return;
    const paused = workspace.unprotectedSites.includes(site);
    workspace.unprotectedSites = paused
      ? workspace.unprotectedSites.filter(host => host !== site)
      : [...workspace.unprotectedSites, site];
    saveWorkspaces(this.workspaces);
    this.sendState();
    tab.view.webContents.reload();
  }
  state() {
    const active = this.activeTab();
    return {
      workspaces: this.workspaces.map(({ id, name }) => ({ id, name })),
      activeWorkspaceId: this.activeWorkspaceId,
      tabs: this.visibleTabs().map(t => ({
        id: t.id,
        title: t.view.webContents.getTitle() || "New tab",
        url: t.view.webContents.getURL() === HOME_URL ? "" : t.view.webContents.getURL(),
        loading: t.view.webContents.isLoading(),
        canGoBack: t.view.webContents.navigationHistory.canGoBack(),
        canGoForward: t.view.webContents.navigationHistory.canGoForward(),
        active: t.id === this.activeTabId
      })),
      activeUrl: active && active.view.webContents.getURL() !== HOME_URL ? active.view.webContents.getURL() : "",
      activeTitle: active?.view.webContents.getTitle() || "",
      activeHostname: hostnameOf(active?.view.webContents.getURL()),
      protectionEnabled: Boolean(blocker),
      siteFilteringPaused: Boolean(active && this.activeWorkspace()?.unprotectedSites.includes(hostnameOf(active.view.webContents.getURL())))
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
  async createTab(target = HOME_URL) {
    const workspace = this.activeWorkspace();
    const view = new WebContentsView({
      webPreferences: {
        partition: workspace.partition,
        contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
        webviewTag: false, allowRunningInsecureContent: false
      }
    });
    const tab = { id: newId(), workspaceId: workspace.id, view };
    this.tabs.push(tab);
    this.window.contentView.addChildView(view);
    view.webContents.setWindowOpenHandler(({ url }) => {
      if (isWebURL(url)) this.createTab(url);
      return { action: "deny" };
    });
    view.webContents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown" || !(input.control || input.meta)) return;
      const key = input.key.toLowerCase();
      if (key === "l") { event.preventDefault(); this.toolbar.webContents.focus(); this.toolbar.webContents.send("browser:focus-address"); }
      else if (key === "t") { event.preventDefault(); this.createTab(HOME_URL); }
      else if (key === "w") { event.preventDefault(); this.closeTab(tab.id); }
      else if (key === "r") { event.preventDefault(); view.webContents.reload(); }
    });
    const blockNonWebNavigation = (event, details) => {
      const url = typeof details === "string" ? details : details?.url;
      if (url === HOME_URL) return;
      if (!isWebURL(url)) event.preventDefault();
    };
    view.webContents.on("will-navigate", blockNonWebNavigation);
    view.webContents.on("will-redirect", blockNonWebNavigation);
    for (const event of ["did-navigate", "did-navigate-in-page", "page-title-updated", "did-start-loading", "did-stop-loading"]) {
      view.webContents.on(event, () => this.sendState());
    }
    const ses = session.fromPartition(workspace.partition);
    if (blocker && !blocker.isBlockingEnabled(ses)) blocker.enableBlockingInSession(ses);
    ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    this.activeTabId = tab.id;
    this.layout();
    const destination = normalizedURL(target);
    if (destination && destination !== HOME_URL) {
      try { await view.webContents.loadURL(destination); } catch {}
    }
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
    const clean = String(name || "").trim().slice(0, 32);
    if (!clean || this.workspaces.length >= 8) return;
    const workspace = { id: newId(), name: clean, partition: "persist:space_" + newId().replaceAll("-", ""), unprotectedSites: [] };
    this.workspaces.push(workspace);
    saveWorkspaces(this.workspaces);
    this.activeWorkspaceId = workspace.id;
    await this.createTab(HOME_URL);
    this.sendState();
  }
  async switchWorkspace(id) {
    if (!this.workspaces.some(w => w.id === id)) return;
    this.activeWorkspaceId = id;
    const tabs = this.visibleTabs();
    if (tabs.length) this.activeTabId = tabs[0].id;
    else await this.createTab(HOME_URL);
    this.layout();
    this.sendState();
  }
  async closeTab(id = this.activeTabId) {
    const i = this.tabs.findIndex(t => t.id === id && t.workspaceId === this.activeWorkspaceId);
    if (i < 0) return;
    const [tab] = this.tabs.splice(i, 1);
    this.window.contentView.removeChildView(tab.view);
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.destroy();
    const rest = this.visibleTabs();
    if (!rest.length) await this.createTab(HOME_URL);
    else if (this.activeTabId === id) this.activeTabId = rest[Math.min(i, rest.length - 1)].id;
    this.layout();
    this.sendState();
  }
  async endWorkspace() {
    const workspace = this.activeWorkspace();
    const closing = this.tabs.filter(t => t.workspaceId === workspace.id);
    this.tabs = this.tabs.filter(t => t.workspaceId !== workspace.id);
    for (const tab of closing) {
      this.window.contentView.removeChildView(tab.view);
      if (!tab.view.webContents.isDestroyed()) tab.view.webContents.destroy();
    }
    const ses = session.fromPartition(workspace.partition);
    await ses.clearStorageData();
    await ses.clearCache();
    await this.createTab(HOME_URL);
    this.sendState();
  }
  dispose() {
    for (const tab of this.tabs) if (!tab.view.webContents.isDestroyed()) tab.view.webContents.destroy();
    this.tabs = [];
  }
}

let browserApp = null;
let blocker = null;

function installSiteFilteringOverrides() {
  if (!blocker) return;
  const onBeforeRequest = blocker.onBeforeRequest.bind(blocker);
  blocker.onBeforeRequest = (details, callback) => {
    if (browserApp?.isSiteFilteringPaused(details.webContentsId ?? details.webContents?.id, details.url)) return callback({});
    onBeforeRequest(details, callback);
  };
  const onHeadersReceived = blocker.onHeadersReceived.bind(blocker);
  blocker.onHeadersReceived = (details, callback) => {
    if (browserApp?.isSiteFilteringPaused(details.webContentsId ?? details.webContents?.id, details.url)) return callback({});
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
  ipcMain.handle("browser:navigate", (event, value) => fromToolbar(event) && browserApp.navigate(value));
  ipcMain.handle("browser:new-tab", async (event, value) => {
    if (!fromToolbar(event)) return;
    await browserApp.createTab(value || HOME_URL);
  });
  ipcMain.handle("browser:close-tab", (event, id) => fromToolbar(event) && browserApp.closeTab(id));
  ipcMain.handle("browser:activate-tab", (event, id) => {
    if (!fromToolbar(event) || !browserApp.visibleTabs().some(t => t.id === id)) return;
    browserApp.activeTabId = id; browserApp.layout(); browserApp.sendState();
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
  ipcMain.handle("browser:reload", event => fromToolbar(event) && browserApp.activeTab()?.view.webContents.reload());
  ipcMain.handle("browser:toggle-site-filtering", event => fromToolbar(event) && browserApp.toggleSiteFiltering());
  ipcMain.handle("browser:end-workspace", event => fromToolbar(event) && browserApp.endWorkspace());
}
app.whenReady().then(() => {
  try { blocker = loadBlocker(); installSiteFilteringOverrides(); }
  catch (error) { console.error("Roomtrail content filtering could not be initialized:", error.message); }
  registerIPC();
  browserApp = new BrowserApp();
});
app.on("activate", () => { if (!browserApp) browserApp = new BrowserApp(); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

