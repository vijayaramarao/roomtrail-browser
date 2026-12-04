// SPDX-License-Identifier: GPL-3.0-or-later
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("browserAPI", {
  state: () => ipcRenderer.invoke("browser:state"),
  smokeKeyboardShortcut: (target, shortcut) => ipcRenderer.invoke("browser:smoke-keyboard-shortcut", target, shortcut),
  smokeCrashActivePage: () => ipcRenderer.invoke("browser:smoke-crash-active-page"),
  smokeCrashToolbar: () => ipcRenderer.invoke("browser:smoke-crash-toolbar"),
  smokeExitMain: () => ipcRenderer.invoke("browser:smoke-exit-main"),
  openLegal: () => ipcRenderer.invoke("browser:open-legal"),
  navigate: value => ipcRenderer.invoke("browser:navigate", value),
  newTab: value => ipcRenderer.invoke("browser:new-tab", value),
  closeTab: id => ipcRenderer.invoke("browser:close-tab", id),
  activateTab: id => ipcRenderer.invoke("browser:activate-tab", id),
  selectWorkspace: id => ipcRenderer.invoke("browser:workspace", id),
  addWorkspace: name => ipcRenderer.invoke("browser:add-workspace", name),
  back: () => ipcRenderer.invoke("browser:back"),
  forward: () => ipcRenderer.invoke("browser:forward"),
  reload: () => ipcRenderer.invoke("browser:reload"),
  toggleSiteFiltering: () => ipcRenderer.invoke("browser:toggle-site-filtering"),
  endWorkspace: () => ipcRenderer.invoke("browser:end-workspace"),
  setRestoreTabs: enabled => ipcRenderer.invoke("browser:restore-tabs", enabled),
  onFocusAddress: callback => ipcRenderer.on("browser:focus-address", callback),
  onState: callback => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("browser:state", listener);
    return () => ipcRenderer.removeListener("browser:state", listener);
  }
});

