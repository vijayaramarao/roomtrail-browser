// SPDX-License-Identifier: GPL-3.0-or-later
const byId = id => document.getElementById(id);
const address = byId("address");
let latest = null;
let renderedZoomTabId = null;
let renderedZoomPercent = null;

function makeButton(className, text, label) {
  const button = document.createElement("button");
  button.className = className;
  button.type = "button";
  button.textContent = text;
  if (label) button.setAttribute("aria-label", label);
  return button;
}
function render(state) {
  if (!state) return;
  latest = state;
  const workspaceList = byId("workspaces");
  const tabList = byId("tabs");
  const hadWorkspaceFocus = workspaceList.contains(document.activeElement);
  const focusedWorkspaceId = hadWorkspaceFocus ? document.activeElement.dataset.workspaceId : null;
  const hadTabFocus = tabList.contains(document.activeElement);
  const focusedTabId = hadTabFocus ? document.activeElement.dataset.tabId : null;
  const notice = byId("notice");
  if (state.activeError === "ERR_RENDERER_CRASHED") {
    notice.textContent = "Page renderer stopped (ERR_RENDERER_CRASHED). Reload to recover this tab.";
    notice.dataset.kind = "error";
    notice.setAttribute("role", "alert");
  } else if (state.activeError) {
    notice.textContent = `Page failed to load (${state.activeError}). Check the address or connection and retry.`;
    notice.dataset.kind = "error";
    notice.setAttribute("role", "alert");
  } else if (notice.dataset.kind === "error") {
    notice.textContent = "";
    delete notice.dataset.kind;
    notice.setAttribute("role", "status");
  }
  const privacyNote = byId("privacy-note");
  privacyNote.lastChild.textContent = state.protectionEnabled
    ? " Local filtering · no app telemetry"
    : " Filtering unavailable · no app telemetry";
  privacyNote.classList.toggle("unavailable", !state.protectionEnabled);
  privacyNote.title = state.protectionEnabled
    ? "Best-effort EasyList and EasyPrivacy filtering from bundled rules; no filter-list downloads or anonymity protection."
    : "Bundled content-filter rules could not be loaded. Browsing is unprotected.";
  const siteFiltering = byId("site-filtering");
  siteFiltering.disabled = !state.protectionEnabled || !state.activeHostname;
  siteFiltering.textContent = !state.protectionEnabled
    ? "Filters n/a"
    : !state.activeHostname ? "No site" : state.siteFilteringPaused ? "Filters off" : "Filters on";
  siteFiltering.setAttribute("aria-label", !state.protectionEnabled
    ? "Content filtering is unavailable"
    : !state.activeHostname ? "No website selected for filtering control"
      : `${state.siteFilteringPaused ? "Resume" : "Pause"} filtering on ${state.activeHostname}, including third-party page requests`);
  siteFiltering.title = !state.protectionEnabled
    ? "Bundled filter rules are unavailable; browsing is unprotected."
    : state.activeHostname
      ? `${state.siteFilteringPaused ? "Resume" : "Pause"} filtering for ${state.activeHostname} in this workspace. While paused, requests from pages on this hostname—including third-party requests—are not filtered. The page reloads when changed.`
      : "Navigate to a website to control filtering for that hostname.";
  siteFiltering.classList.toggle("paused", state.siteFilteringPaused);
  workspaceList.replaceChildren();
  for (const workspace of state.workspaces) {
    const selected = workspace.id === state.activeWorkspaceId;
    const button = makeButton("workspace-chip" + (selected ? " active" : ""), workspace.name);
    button.dataset.workspaceId = workspace.id;
    button.tabIndex = selected ? 0 : -1;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(selected));
    button.title = workspace.name;
    button.addEventListener("click", () => window.browserAPI.selectWorkspace(workspace.id));
    workspaceList.append(button);
  }

  tabList.replaceChildren();
  for (const tab of state.tabs) {
    const loading = Boolean(tab.loading);
    const button = makeButton("tab" + (tab.active ? " active" : "") + (loading ? " loading" : ""), "");
    button.dataset.tabId = tab.id;
    button.tabIndex = tab.active ? 0 : -1;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(tab.active));
    button.title = tab.url || tab.title;
    if (loading) {
      button.setAttribute("aria-label", `Loading: ${tab.title}`);
      button.setAttribute("aria-busy", "true");
      const indicator = document.createElement("span");
      indicator.className = "tab-loading-indicator";
      indicator.setAttribute("aria-hidden", "true");
      button.append(indicator);
    }
    const title = document.createElement("span");
    title.className = "tab-title";
    title.textContent = tab.title;
    button.append(title);
    button.addEventListener("click", () => window.browserAPI.activateTab(tab.id));
    tabList.append(button);
  }
  const activeTab = state.tabs.find(tab => tab.active);
  const zoomPercent = state.pageZoomPercent || 100;
  const zoomText = `Zoom ${zoomPercent}%`;
  const zoomLevel = byId("zoom-level");
  if (zoomLevel.textContent !== zoomText) zoomLevel.textContent = zoomText;
  const zoomTabChanged = renderedZoomTabId !== null && activeTab?.id !== renderedZoomTabId;
  const zoomChanged = renderedZoomPercent !== null && zoomPercent !== renderedZoomPercent;
  const zoomStatus = byId("zoom-status");
  if (zoomTabChanged) {
    if (zoomStatus.textContent) zoomStatus.textContent = "";
  } else if (zoomChanged) {
    zoomStatus.textContent = `Page zoom ${zoomPercent} percent`;
  }
  renderedZoomTabId = activeTab?.id || null;
  renderedZoomPercent = zoomPercent;
  const closeActiveTab = byId("close-active-tab");
  closeActiveTab.disabled = !activeTab;
  closeActiveTab.setAttribute("aria-label", activeTab ? `Close active tab: ${activeTab.title}` : "No active tab to close");
  closeActiveTab.title = activeTab ? `Close active tab: ${activeTab.title}` : "No active tab to close";
  if (hadWorkspaceFocus) {
    [...workspaceList.children].find(button => button.dataset.workspaceId === focusedWorkspaceId)?.focus();
  }
  if (hadTabFocus) {
    ([...tabList.children].find(button => button.dataset.tabId === focusedTabId)
      || [...tabList.children].find(button => button.getAttribute("aria-selected") === "true"))?.focus();
  }

  if (document.activeElement !== address) address.value = state.activeUrl || "";
  address.title = state.activeUrlTruncated
    ? "This address is shortened for display; the page remains loaded at its full address."
    : "Address";
  const restoreTabs = byId("restore-tabs");
  restoreTabs.checked = Boolean(state.workspaces.find(w => w.id === state.activeWorkspaceId)?.restoreTabs);
  restoreTabs.title = "Save up to 50 HTTP(S) tab addresses on this device. Credentials, query parameters, and fragments are removed.";
  byId("back").disabled = !state.tabs.find(t => t.active)?.canGoBack;
  byId("forward").disabled = !state.tabs.find(t => t.active)?.canGoForward;
  document.title = state.activeTitle ? state.activeTitle + " — Roomtrail" : "Roomtrail";
}
byId("address-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (latest?.activeUrlTruncated && address.value === latest.activeUrl) {
    byId("notice").textContent = "This address is shortened for display. Edit or replace it before navigating.";
    return;
  }
  const accepted = await window.browserAPI.navigate(address.value);
  byId("notice").textContent = accepted
    ? "Experimental · site permissions are denied by default"
    : "Local paths and unsupported URL schemes are not sent to search.";
  if (accepted) address.blur();
});
byId("legal").addEventListener("click", () => window.browserAPI.openLegal());
byId("back").addEventListener("click", () => window.browserAPI.back());
byId("forward").addEventListener("click", () => window.browserAPI.forward());
byId("reload").addEventListener("click", () => window.browserAPI.reload());
byId("site-filtering").addEventListener("click", () => window.browserAPI.toggleSiteFiltering());
byId("close-active-tab").addEventListener("click", () => {
  const active = latest?.tabs.find(tab => tab.active);
  if (active) window.browserAPI.closeTab(active.id);
});
byId("new-tab").addEventListener("click", () => window.browserAPI.newTab());
function enableTablistKeyboardNavigation(tablist) {
  tablist.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const items = [...tablist.querySelectorAll('[role="tab"]')];
    const currentIndex = items.indexOf(event.target.closest('[role="tab"]'));
    if (currentIndex < 0 || items.length < 2) return;
    const nextIndex = event.key === "Home" ? 0
      : event.key === "End" ? items.length - 1
        : event.key === "ArrowRight" ? (currentIndex + 1) % items.length
          : (currentIndex - 1 + items.length) % items.length;
    event.preventDefault();
    items[nextIndex].focus();
    if (nextIndex !== currentIndex) items[nextIndex].click();
  });
}
enableTablistKeyboardNavigation(byId("workspaces"));
enableTablistKeyboardNavigation(byId("tabs"));
const addWorkspaceButton = byId("add-workspace");
const workspaceNameForm = byId("workspace-name-form");
const workspaceNameInput = byId("workspace-name");
function closeWorkspaceNameForm({ returnFocus = false } = {}) {
  workspaceNameForm.hidden = true;
  workspaceNameInput.value = "";
  addWorkspaceButton.setAttribute("aria-expanded", "false");
  if (returnFocus) addWorkspaceButton.focus();
}
addWorkspaceButton.addEventListener("click", () => {
  if (!workspaceNameForm.hidden) { closeWorkspaceNameForm({ returnFocus: true }); return; }
  workspaceNameForm.hidden = false;
  addWorkspaceButton.setAttribute("aria-expanded", "true");
  workspaceNameInput.focus();
});
workspaceNameForm.addEventListener("submit", async event => {
  event.preventDefault();
  const name = workspaceNameInput.value.trim();
  if (!name) return;
  closeWorkspaceNameForm({ returnFocus: true });
  await window.browserAPI.addWorkspace(name);
});
workspaceNameInput.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  event.preventDefault();
  closeWorkspaceNameForm({ returnFocus: true });
});
workspaceNameInput.addEventListener("blur", event => {
  if (event.relatedTarget === addWorkspaceButton) return;
  if (!workspaceNameForm.hidden) closeWorkspaceNameForm();
});
byId("restore-tabs").addEventListener("change", event => window.browserAPI.setRestoreTabs(event.target.checked));
byId("end-workspace").addEventListener("click", async () => {
  const workspace = latest?.workspaces.find(w => w.id === latest.activeWorkspaceId);
  if (!workspace) return;
  const confirmed = window.confirm("Clear cookies, cache, site storage, and saved tab addresses for “" + workspace.name + "”? This signs sites out in this workspace. Other workspaces are not affected.");
  if (confirmed) {
    const cleared = await window.browserAPI.endWorkspace();
    const notice = byId("notice");
    notice.textContent = cleared ? "Workspace browsing data cleared." : "Workspace data could not be fully cleared. Try again.";
    if (cleared) {
      delete notice.dataset.kind;
      notice.setAttribute("role", "status");
    } else {
      notice.dataset.kind = "error";
      notice.setAttribute("role", "alert");
    }
  }
});
document.addEventListener("keydown", event => {
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key === "l") { event.preventDefault(); address.focus(); address.select(); }
  else if (key === "t") { event.preventDefault(); window.browserAPI.newTab(); }
  else if (key === "w") { event.preventDefault(); const active=latest?.tabs.find(t=>t.active); if(active) window.browserAPI.closeTab(active.id); }
});
window.browserAPI.onState(render);
window.browserAPI.onFocusAddress(() => { address.focus(); address.select(); });
window.browserAPI.state().then(render);

