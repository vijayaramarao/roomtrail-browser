# Manual Windows accessibility test protocol

This protocol is a repeatable **manual test plan**, not evidence that Roomtrail has passed accessibility testing. It uses maintained, free standard tools—[NVDA](https://www.nvaccess.org/download/) or built-in Windows Narrator—plus Windows keyboard, Contrast themes, and Roomtrail's built-in page zoom. It adds no custom accessibility automation.

The packaged Windows smoke already checks representative control names and tab-list DOM state, Arrow/Home/End focus behavior, zoom DOM feedback and bounds, and fixed renderer-crash recovery state. Those checks do not operate a screen reader or judge visible focus, reading order, announcement timing, Contrast themes, or layout; this protocol covers those manual observations without replacing the smoke.

## Safety and setup

- Test a trusted packaged build and record its exact 40-character Git commit. Use a fresh, disposable profile, for example by starting `Roomtrail.exe --user-data-dir="%TEMP%\\roomtrail-a11y-<commit>"` from Command Prompt with a new folder name.
- Use only Roomtrail's blank page, `example.com`, local fixtures, and dummy workspace names such as `Manual A` and `Manual B`. Do not sign in or enter personal data.
- Never put private URLs, history, page content, local paths, credentials, profile paths, or screenshots in the report. Sanitize observations before sharing them.
- Use either the current stable NVDA release or the Narrator version included with the recorded Windows build. Do not run both screen readers at once. Learn the chosen tool's basic reading, focus, and stop-speech commands before testing.
- Record the Windows version/build, Roomtrail commit, packaged/source build type, screen reader and version, display scaling, window size/state, keyboard layout, and active Contrast theme. Keep the profile until the run is complete, then close Roomtrail and remove that disposable folder.

For every numbered section, record **Pass**, **Fail**, or **Blocker** and one short sanitized observation. A pass requires every expectation in that section; otherwise identify the failed step. Restart with a fresh profile if earlier state makes a result ambiguous.

## 1. Keyboard-only operation and focus

1. Turn the screen reader off. Disconnect or do not use the mouse after Roomtrail opens.
2. Press `Tab` and `Shift+Tab` through the toolbar. Confirm each operable control can be reached, focus order follows the visible rows, disabled controls are skipped or clearly disabled, and a visible focus indicator is not clipped or hidden.
3. Activate buttons with `Enter` or `Space`. Use only harmless controls: Legal, New tab, Restore tabs, and Go. Close Legal and return to Roomtrail without a mouse.
4. Press `Ctrl+L`; confirm focus moves to **Address or search** and its text is selected. Enter `example.com`, submit with `Enter`, then use keyboard-only Back, Forward, and Reload. Confirm focus remains visible and navigation does not trap the keyboard.
5. Press `Ctrl+T` and `Ctrl+W`; confirm a tab opens and closes and that focus returns to a sensible, visible location. If keyboard focus cannot move between the toolbar and page content, record a failure or blocker with the last announced control.

## 2. Workspace and open-tab semantics

1. Create two dummy workspaces named `Manual A` and `Manual B`, and create at least two tabs in one workspace.
2. `Tab` to the **Workspaces** list. Use Left/Right Arrow, `Home`, and `End`. Confirm one item is selected, one item is in the `Tab` sequence, arrow movement changes selection, and visible focus follows the selected item after rerendering.
3. Repeat for the **Open tabs** list. Confirm one open tab is selected and focus does not disappear when switching or closing tabs.
4. Repeat steps 2–3 with the chosen screen reader. Confirm each list is announced as a tab list (or equivalent), each item has a useful name and selected/not-selected state, and the selected item agrees with the visible workspace or page.
5. Switch workspaces and confirm the open-tab list changes without stale names or an incorrect selected state.

## 3. Names, states, reading order, and address controls

1. Start NVDA or press `Ctrl+Windows+Enter` to start Narrator. Use the screen reader's document-reading commands to inspect non-focusable text in order, then use `Tab`/`Shift+Tab` and its focus-reading command for controls.
2. Confirm the document reading order follows Workspaces, Add a workspace, protection status, Legal; then Back, Forward, Reload, visible zoom, Address or search, Go, filtering, Restore tabs, Clear space; then Open tabs, Close active tab, and New tab. Confirm the keyboard focus order contains the operable controls in that sequence. Record any missing, duplicated, or unexpectedly reordered item.
3. Confirm icon-only controls expose useful names, Back/Forward and Close active tab expose disabled state when unavailable, Restore tabs exposes checked state, and the filtering control conveys its current action/state for `example.com`.
4. In the address control, confirm `Ctrl+L`, text entry, `Enter`, Back/Forward, and Reload are announced without exposing anything beyond `example.com`. Confirm the selected tab's name and address update after navigation.
5. Check the Legal window's title, reading order, and close/return behavior. Sampling its opening content is sufficient; this protocol does not re-audit all bundled legal text.

## 4. Zoom feedback and layout

Roomtrail's `Ctrl+Plus`, `Ctrl+Minus`, and `Ctrl+0` change **page content zoom**, not Windows display scaling or the toolbar size.

1. With focus first in the toolbar and then in the `example.com` page, press `Ctrl+Plus`, `Ctrl+Minus`, and `Ctrl+0`. Confirm the visible `Zoom N%` value changes, focus stays on the same logical control/content, and reset returns to 100%.
2. With the screen reader running, change zoom once. Confirm one concise status such as `Page zoom 110 percent` is announced. Switch between tabs with different zoom values and confirm a tab switch does not announce a false zoom change.
3. Increase page zoom to 200%, then 300%. At each value, inspect `example.com` and all Roomtrail toolbar rows at the smallest practical test window and maximized. Confirm content remains operable, toolbar controls do not overlap or become unreachable, labels and focus are not clipped, and any overflow can be reached by keyboard. Record exact window size/state for a failure.
4. Confirm zoom stops at 300%, returns to 100% with `Ctrl+0`, and remains specific to the tab where it was changed.

## 5. Errors and live regions

1. Navigate to an unused local endpoint such as `http://127.0.0.1:9/` (do not start a service there). Confirm the fixed load-failure notice is visible and announced as an alert, contains only a bounded `ERR_*` code, and does not repeatedly announce while idle.
2. Navigate back to `example.com`. Confirm the error clears and focus remains usable.
3. **Maintainer-only controlled crash check:** close Roomtrail, then restart the same disposable build with `--roomtrail-smoke-renderer-crash --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222`. Close unrelated untrusted local programs first because another local process could inspect this loopback endpoint. Open `http://127.0.0.1:9222` in a Chromium browser, inspect the Roomtrail toolbar target, and run `window.browserAPI.smokeCrashActivePage()` once in that target's console. Do not run it on a normal profile. Confirm the app window stays open, the screen reader announces `Page renderer stopped (ERR_RENDERER_CRASHED). Reload to recover this tab.`, workspace/tab identity remains understandable, and keyboard Reload recovers `example.com` and clears the alert. Close Roomtrail to end the debugging endpoint. If the toolbar target or guarded hook is unavailable, record **Blocker**; do not substitute a real crash or alter the app.
4. Confirm the zoom status uses a polite status announcement while load/crash failures receive alert treatment. Record missing, duplicate, stale, or excessively repeated speech.

## 6. Windows Contrast themes

1. At 100% zoom, use Windows Settings > Accessibility > Contrast themes to apply one built-in theme. Record its name. Do not edit Roomtrail CSS or use a browser extension.
2. Repeat the keyboard focus route, selected workspace/tab checks, disabled controls, Restore tabs checked state, address entry, filtering state, zoom text, and local error notice.
3. Confirm text and control boundaries remain perceivable, visible focus is distinct, selected and error states do not rely on color alone, and Windows does not hide labels or controls. Record failures rather than claiming a contrast ratio unless it was separately measured with an identified standard tool.
4. Turn the Contrast theme off and confirm Roomtrail remains operable.

## 7. Windows reduced motion

1. In Windows Settings > Accessibility > Visual effects, turn **Animation effects** off. Do not edit Roomtrail CSS or use a browser extension.
2. Repeat workspace and open-tab selection, opening and closing Legal, creating and closing a tab, load-error recovery, and page-zoom changes using the keyboard and chosen screen reader.
3. Confirm every state change remains perceivable, focus and announcements occur at the expected time, and no essential information depends on animation. Record a failure for delayed, missing, or duplicate visual or spoken state feedback.
4. Restore the original Windows animation setting after the sample.

## Validated evidence format

After the human run, copy the following fixed-field JSON to a local temporary file and replace only the values. Use `pass`, `fail`, `blocker`, or `not-tested` for every result. Split keyboard operation from visible focus so a keyboard-functional control cannot hide a visual-focus failure. Do not infer or automate outcomes.

```json
{
  "schemaVersion": 1,
  "revision": "0000000000000000000000000000000000000000",
  "generatedAt": "2026-12-12T07:00:00.000Z",
  "windows": {
    "edition": "Windows 11",
    "versionBuild": "24H2 build 26100.7462",
    "architecture": "x64",
    "displayScalingPercent": 150,
    "windowState": "restored",
    "windowWidth": 1280,
    "windowHeight": 720,
    "keyboardLayout": "US",
    "contrastTheme": "Dusk"
  },
  "assistiveTechnology": {
    "name": "NVDA",
    "version": "2026.1"
  },
  "results": {
    "keyboardOperation": "not-tested",
    "visibleFocus": "not-tested",
    "workspaceTabSemantics": "not-tested",
    "screenReaderNamesStatesOrder": "not-tested",
    "zoomFeedbackLayout": "not-tested",
    "errorAnnouncements": "not-tested",
    "contrastTheme": "not-tested",
    "reducedMotion": "not-tested"
  },
  "sanitizationReviewCompleted": true
}
```

The allowed values and bounds are defined by [`accessibility-evidence.schema.json`](accessibility-evidence.schema.json). Generate a new Markdown report locally from the repository root:

```powershell
npm run report:accessibility -- .\accessibility-evidence.json .\accessibility-report.md
```

The command rejects unknown/missing fields, arbitrary outcomes, unbounded metadata, non-canonical timestamps, incomplete sanitization review, inputs over 64 KiB, and an existing output path. Review the generated Markdown before sharing it, then remove the temporary JSON. The report intentionally has no field for observations, screenshots, recordings, page content, URLs, browsing history, local/profile paths, workspace names, client data, or free-form notes. Discuss a failure or blocker separately only after applying the same privacy boundary.

A generated `PASS` records one human-observed sample on the exact revision and configuration. The generator does not operate a screen reader, inspect the UI, fabricate outcomes, establish WCAG conformance, or complete the broad accessibility gate. Keep separate reports for NVDA and Narrator.

## Limits

A completed report is one manual sample on the recorded Windows/tool configuration. It is not a WCAG conformance audit, accessibility certification, security/privacy review, or evidence for other operating systems, assistive technologies, websites, Electron versions, or third-party compatibility. NVDA and Narrator results must be reported separately; success with one does not imply success with the other. The protocol does not test speech recognition, switch access, Braille displays, touch, cognitive accessibility, every Windows theme/scale, or every crash mode. Keep the broad accessibility review open until appropriately scoped testing and remediation are actually completed.
