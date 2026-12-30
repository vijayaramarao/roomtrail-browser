# Manual Windows crash/log privacy evidence

This protocol prepares one privacy-bounded manual sample for crash/log review. It does not claim that review happened, and its availability does not close the broad crash/log release gate. Use only an exact reviewed packaged revision on a disposable Windows VM with synthetic localhost content and a fresh Roomtrail profile.

## Safety and data boundary

- Do not use real browsing, accounts, credentials, client data, or an existing profile.
- Do not upload or attach crash dumps, logs, screenshots, profiles, or other artifacts. Do not copy file names or paths into evidence.
- Do not automate destructive crashes, OOM, disk exhaustion, process storms, or resource-exhaustion tests. Mark a class `not-tested` when it cannot be exercised safely with an already reviewed bounded method.
- Keep Windows crash-reporting settings unchanged unless a separately reviewed test plan explicitly requires a disposable-VM change. Record only the enumerated mode.
- Use only fixed synthetic markers. Never search artifacts for real page content. Record only `absent`, `present`, or `not-inspected`; never record the marker value.
- Inventory locally. Count only recognized, oversized, excess, and unrecognized candidate artifacts, each capped at 10,000. Do not put names, paths, sizes, contents, hashes, timestamps, or excerpts in the input or report.

## Packaged CI observation (supplemental only)

Before the native crash, hosted smoke logs `Native crash WER configuration:` from read-only user and machine WER keys and their Policies counterparts. Only Disabled (DWORD 0–1) and Consent\DefaultConsent (DWORD 1–4) are reported. `missing` means key or value absent, `access-denied` means registry access was refused, and `unknown` covers unsupported values or probe failure. These runner settings do not resolve effective policy, establish transmission, or replace manual review.

Hosted smoke logs `Native crash Application events:` for the existing native crash through recovery (maximum 120 seconds, before toolbar crashes). A read-only Application query pairs Application Error/1000, Windows Error Reporting/1001 and Application Hang/1002. `observed` reports candidate and Roomtrail event counts (0–200), matching exactly Roomtrail.exe without case sensitivity in named AppName or known WER application signature P1 fields. Missing or ambiguous attribution, unsupported signatures or a 201st event yield `inconclusive`; invalid windows, query failures, timeout or malformed output yield `unavailable`. Neither means zero. Messages are not rendered; raw fields stay inside the probe. Other processes and delayed events can affect counts; these observations establish neither crash causality nor upload behavior.

In the Windows package job, look for `Native crash WER entry counts` immediately after native crash recovery. It compares direct entries (files or directories) in local CrashDumps and user/machine WER queues and archives just before Browser.crash and after relaunch, before toolbar crashes. No recursion or content reads in these locations. Only `observed` with count zero means an opened directory was empty. Missing directories, unknown/access errors and truncation beyond 10,000 are incomplete. Unrelated activity and delayed reporting can affect either snapshot. Counts establish neither attribution, policy nor upload behavior.

Both modes print aggregate inventory only; Actions also withholds failure diagnostics.

After shutdown, look for `Profile diagnostic marker scan:` in Windows package logs. Only the disposable profile’s known root diagnostic names and direct diagnostic-directory log/text files are eligible (see windows-crash-inventory.js). Dumps, site storage, links and OS locations are never searched. Bounds: 10,000 entries, 32 eligible files, 1 MiB each, 8 MiB total. Exact UTF-8 and UTF-16LE/BE matches yield `present` and fail smoke. Only `absent` means at least one eligible file and complete clean coverage within scope. Treat `no-candidates`, `incomplete` (skips, read failures or limits) and `unavailable` (inventory failure) as not-inspected. This does not clear excluded artifacts. Neither snapshot replaces manual review.

## Manual review sequence

1. Confirm the packaged app identifies the exact 40-character revision. Record bounded Windows edition/build, architecture, and the applicable enumerated OS crash-reporting mode.
2. Run and review the packaged localhost smoke for its two page-renderer crashes, one GPU-process crash, fixed main-process exit/relaunch, loopback-CDP-triggered native main-process crash/relaunch, two toolbar-renderer crashes, captured process diagnostics, and retained-profile inventory. The fixed `process.exit(86)` case remains controlled-exit evidence only; only the separate `Browser.crash` case is native main-process crash evidence.
3. If separately approved safe procedures exist, perform any additional manual samples needed for toolbar-renderer failure, GPU-process failure, repeated failures, and Windows crash reporting. Otherwise record `not-tested`. A blocked procedure is `blocker`, not `pass`.
4. For OOM/resource exhaustion, use only pre-existing evidence from a separately reviewed safe run. Do not induce exhaustion for this protocol. In its absence record `not-tested`.
5. Locally inventory retained candidates within the disposable profile and any Windows crash-reporting location covered by the review. Categorize without retaining identifiers: recognized, oversized for the reviewed inspection bound, excess beyond the reviewed candidate bound, or unrecognized. Set `inventoryTruncated` whenever the complete bounded inventory was not observed.
6. Inspect content only when a separate reviewed bound permits it and only for the fixed synthetic marker. Record the two marker outcomes for process diagnostics and retained artifacts. `present` makes the overall report fail; `not-inspected` keeps it incomplete.
7. Complete every enumerated outcome. `pass` means the sampled class stayed inside the stated privacy boundary; it does not mean no artifact exists. Set `sanitizationReviewCompleted` to `true` only after confirming the input has no prohibited data.

## Resource exhaustion: existing evidence only

1. Select at most one pre-existing, separately safety-reviewed, synthetic-only sample from the exact packaged revision and matching Windows configuration. Do not induce or replay exhaustion. Require evidence identifying the affected Roomtrail process and attributing its failure to resource exhaustion. A generic termination, controlled exit, `Browser.crash` or simulated error is not attribution. Without a qualifying sample, set `results.resourceExhaustion` to `not-tested` and stop this step.
2. Within the original observation window, compare recorded UI/state and recovery or termination behavior against the fixed crash-state boundary. Check diagnostic and retained-artifact marker outcomes, bounded profile inventory and Windows reporting observations from the same event. Do not reopen dumps, expand inspection bounds or copy raw evidence. Use `not-inspected` for unchecked marker surfaces and preserve inventory truncation.
3. Record `fail` for a privacy violation, including a marker on either surface. Otherwise use `blocker` if access or safety prevents review of a qualifying sample, or `not-tested` for incomplete observations. Use `pass` only for a fully reviewed sample within the privacy boundary, with both markers absent, complete bounded inventory and known reporting behavior. Never overwrite an earlier failure. This result covers only the observed event, not general OOM resilience.

## Exact completion rule

The crash/log report is `PASS` only when all ten result fields are `pass`, both synthetic-marker outcomes are `absent`, and `inventoryTruncated` is `false`. A zero candidate count does not replace Windows crash-reporting review. A successful controlled exit does not replace the native main-process sample. Source inspection, protocol availability, or an unexecuted helper does not replace manual evidence.

For the data-flow report's `diagnosticsAndCrashEvidence` category, record `pass` only after reviewing the same exact packaged revision and confirming that ordinary diagnostics, opt-in filter diagnostics, fixed navigation/crash state, the completed packaged crash smoke, known Windows crash-reporting behavior, and the crash/log evidence boundary all match `PRIVACY.md` and `SECURITY.md`. If native-main-process, resource-exhaustion, or Windows-reporting evidence required by that review is absent, retain `not-tested`. This category can pass without closing the broader crash/log release gate only when its narrower data-flow observations are complete; it cannot waive a missing observation.

## Reviewed Windows Sandbox command

Use a disposable Windows Sandbox with networking disabled after obtaining the reviewed source and dependency cache. From that exact source tree in PowerShell:

```powershell
npm ci --offline
npm run check
npm run check:privacy
npm run dist:win
node .\scripts\windows-smoke.js .\release\win-unpacked\Roomtrail.exe
```

Before the smoke, capture only bounded Windows reporting state and counts:

```powershell
$roomtrailReviewStart = Get-Date
$roomtrailWerKeys = [ordered]@{
  'user' = 'HKCU:\Software\Microsoft\Windows\Windows Error Reporting'
  'machine' = 'HKLM:\Software\Microsoft\Windows\Windows Error Reporting'
  'user-policy' = 'HKCU:\Software\Policies\Microsoft\Windows\Windows Error Reporting'
  'machine-policy' = 'HKLM:\Software\Policies\Microsoft\Windows\Windows Error Reporting'
  'machine-local-dumps' = 'HKLM:\Software\Microsoft\Windows\Windows Error Reporting\LocalDumps'
}
$roomtrailWerKeys.GetEnumerator() | ForEach-Object {
  $roomtrailWerScope = $_.Key
  try {
    $roomtrailWerPresent = Test-Path -LiteralPath $_.Value -ErrorAction Stop
    $roomtrailWerItem = if ($roomtrailWerPresent) {
      Get-ItemProperty -LiteralPath $_.Value -ErrorAction Stop
    } else {
      $null
    }
  } catch {
    throw "Windows reporting registry review failed for bounded scope $roomtrailWerScope"
  }
  [pscustomobject]@{
    Scope = $roomtrailWerScope
    Present = $roomtrailWerPresent
    Disabled = if ($null -ne $roomtrailWerItem.Disabled) { [int]$roomtrailWerItem.Disabled } else { $null }
    DontSendAdditionalData = if ($null -ne $roomtrailWerItem.DontSendAdditionalData) { [int]$roomtrailWerItem.DontSendAdditionalData } else { $null }
    CorporateServerConfigured = -not [string]::IsNullOrEmpty([string]$roomtrailWerItem.CorporateWERServer)
  }
}
$roomtrailWerRoots = @(
  (Join-Path $env:LOCALAPPDATA 'CrashDumps'),
  (Join-Path $env:LOCALAPPDATA 'Microsoft\Windows\WER'),
  (Join-Path $env:ProgramData 'Microsoft\Windows\WER')
)
$roomtrailWerCountsBefore = @($roomtrailWerRoots | ForEach-Object {
  if (Test-Path -LiteralPath $_) { @(Get-ChildItem -LiteralPath $_ -File -Recurse -Force -ErrorAction Stop | Select-Object -First 10001).Count } else { 0 }
})
$roomtrailWerCountsBefore
```

After the smoke, repeat only the three count expressions into `$roomtrailWerCountsAfter`, then count bounded post-start events without rendering event messages:

```powershell
$roomtrailWerCountsAfter = @($roomtrailWerRoots | ForEach-Object {
  if (Test-Path -LiteralPath $_) { @(Get-ChildItem -LiteralPath $_ -File -Recurse -Force -ErrorAction Stop | Select-Object -First 10001).Count } else { 0 }
})
try {
  $roomtrailWerEventCount = @(Get-WinEvent -FilterHashtable @{
    LogName = 'Application'
    ProviderName = 'Application Error', 'Application Hang', 'Windows Error Reporting'
    Id = 1000, 1001, 1002
    StartTime = $roomtrailReviewStart
  } -MaxEvents 201 -ErrorAction Stop).Count
} catch {
  if ($_.FullyQualifiedErrorId -like 'NoMatchingEventsFound*') {
    $roomtrailWerEventCount = 0
  } else {
    throw 'Bounded Windows reporting event review failed'
  }
}
[pscustomobject]@{
  LocalCrashDumpsBefore = $roomtrailWerCountsBefore[0]
  LocalCrashDumpsAfter = $roomtrailWerCountsAfter[0]
  UserWerBefore = $roomtrailWerCountsBefore[1]
  UserWerAfter = $roomtrailWerCountsAfter[1]
  MachineWerBefore = $roomtrailWerCountsBefore[2]
  MachineWerAfter = $roomtrailWerCountsAfter[2]
  BoundedEventCount = [Math]::Min($roomtrailWerEventCount, 200)
  EventInventoryTruncated = $roomtrailWerEventCount -gt 200
}
```

Do not suppress registry, inventory, or event errors: an error makes the class `blocker`, not a missing key or zero. A file count of 10,001 is the sentinel for `inventoryTruncated`; never copy it into a schema field capped at 10,000. `EventInventoryTruncated` also keeps the Windows-reporting class incomplete. These commands output no artifact names, paths, event messages, or contents. Use the ordinary and policy registry results together to select the documented reporting-mode enum. Conflicting settings, a corporate reporting target, or a policy state not represented by an enum requires `unknown` or `blocker`; do not infer whether Microsoft received anything from local counts.

The smoke uses a fresh temporary profile and localhost-only fixture, invokes one bounded native browser-process crash through the already enabled loopback debugging endpoint, relaunches the same profile, and leaves the profile for local review. Run it once; do not retry a failed native crash until the failure is understood. The command does not exercise resource exhaustion or prove Windows upload behavior. There is intentionally no OOM command in this protocol.

## Validated report

Create a local JSON file matching [`crash-log-evidence.schema.json`](crash-log-evidence.schema.json). The validator requires exact fields, a full revision, canonical UTC time, bounded Windows metadata/counts, fixed outcomes, explicit synthetic-marker handling, and completed sanitization review.

```powershell
npm run report:crash-log -- .\\crash-log-evidence.json .\\crash-log-report.md
```

The command rejects unknown or missing fields, arbitrary outcomes, counts over 10,000, noncanonical timestamps, inputs over 64 KiB, and an existing output path. Review the generated Markdown locally, then remove the temporary JSON. The generator does not inspect Roomtrail, Windows, logs, or artifacts and cannot prove that any manual step occurred.

The generated report excludes crash dumps, file paths, logs, URLs, page content, screenshots, browsing history, credentials, client data, synthetic marker values, and free-form notes. Failures requiring detail must be handled separately under the same privacy boundary.

## Limits

A report covers only its exact revision, Windows configuration, and bounded human-entered sample. Human results can be mistaken or dishonest. `not-tested`, `not-inspected`, blockers, truncation, and unknown OS reporting mode are expected honest outcomes. The protocol does not establish absence of every Windows/Electron artifact, safe OOM behavior, other operating systems, secure deletion, or broad crash/log privacy completion.
