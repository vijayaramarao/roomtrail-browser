// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");
const path = require("node:path");

function countEntries(open) {
  let directory;
  try {
    directory = open();
  } catch (error) {
    return { status: error.code === "ENOENT" ? "missing" : "unknown" };
  }
  try {
    try {
      for (let count = 0; count <= 10000; count++) {
        if (directory.readSync() === null) return { status: "observed", count };
      }
      return { status: "truncated", count: 10000 };
    } finally {
      directory.closeSync();
    }
  } catch {
    return { status: "unknown" };
  }
}

function reportingSnapshot() {
  function sample(base, ...parts) {
    if (!base || !path.isAbsolute(base)) return { status: "unknown" };
    return countEntries(() => fs.opendirSync(path.join(base, ...parts)));
  }
  const local = process.env.LOCALAPPDATA;
  const machine = process.env.ProgramData;
  const wer = ["Microsoft", "Windows", "WER"];
  return {
    localCrashDumps: sample(local, "CrashDumps"),
    userQueue: sample(local, ...wer, "ReportQueue"),
    userArchive: sample(local, ...wer, "ReportArchive"),
    machineQueue: sample(machine, ...wer, "ReportQueue"),
    machineArchive: sample(machine, ...wer, "ReportArchive")
  };
}

function publicInventory(inventory) {
  const { candidateFiles, candidateListTruncated, traversalTruncated, inspected, skippedOversize } = inventory;
  const incomplete = candidateListTruncated || traversalTruncated || skippedOversize.length > 0 || !inspected.length;
  return {
    candidateFiles, candidateListTruncated, traversalTruncated,
    inspected: inspected.length,
    skippedOversize: skippedOversize.length,
    markers: inventory.retainedEvidenceContainsMarkers ? "present" : incomplete ? "not-inspected" : "absent"
  };
}

const configurationProbe = String.raw`
$ErrorActionPreference = 'Stop'
function Read-WerSetting($root, $subkey, $name) {
  $key = $null
  try {
    $key = $root.OpenSubKey($subkey, $false)
    if ($null -eq $key) { return 'missing' }
    $value = $key.GetValue($name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    if ($null -eq $value) { return 'missing' }
    if ($value -is [int] -and $value -in 0,1,2,3,4) { return $value }
    return 'unknown'
  } catch [UnauthorizedAccessException], [System.Security.SecurityException] {
    return 'access-denied'
  } catch {
    return 'unknown'
  } finally {
    if ($null -ne $key) { $key.Dispose() }
  }
}
$result = @{}
foreach ($scope in 'user','machine','userPolicy','machinePolicy') {
  $root = if ($scope.StartsWith('user')) { [Microsoft.Win32.Registry]::CurrentUser } else { [Microsoft.Win32.Registry]::LocalMachine }
  $prefix = if ($scope.EndsWith('Policy')) { 'Software\Policies' } else { 'Software' }
  $base = $prefix + '\Microsoft\Windows\Windows Error Reporting'
  $result[$scope] = @{
    disabled = Read-WerSetting $root $base 'Disabled'
    defaultConsent = Read-WerSetting $root ($base + '\Consent') 'DefaultConsent'
  }
}
$result | ConvertTo-Json -Compress
`;

function reportingConfiguration(run = require("node:child_process").execFileSync) {
  let data;
  try {
    data = JSON.parse(run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", configurationProbe],
      { encoding: "utf8", timeout: 5000, maxBuffer: 8192, stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    // Never forward subprocess diagnostics or partial output.
    data = {};
  }
  const result = {};
  for (const scope of ["user", "machine", "userPolicy", "machinePolicy"]) {
    const { disabled, defaultConsent } = data?.[scope] ?? {};
    result[scope] = {
      disabled: [0, 1, "missing", "access-denied"].includes(disabled) ? disabled : "unknown",
      defaultConsent: [1, 2, 3, 4, "missing", "access-denied"].includes(defaultConsent) ? defaultConsent : "unknown"
    };
  }
  return result;
}

function applicationEvents(start, end, run = require("node:child_process").execFileSync) {
  const unavailable = { status: "unavailable" };
  if (![start, end].every(Number.isSafeInteger) || start < 0 || end <= start ||
      end - start > 120000 || end > 8640000000000000) return unavailable;

  const probe = String.raw`
$ErrorActionPreference = 'Stop'
$query = "*[System[TimeCreated[@SystemTime >= '${new Date(start).toISOString()}' and @SystemTime <= '${new Date(end).toISOString()}'] and ((Provider[@Name='Application Error'] and EventID=1000) or (Provider[@Name='Windows Error Reporting'] and EventID=1001) or (Provider[@Name='Application Hang'] and EventID=1002))]]"
try {
  $records = @(Get-WinEvent -LogName Application -FilterXPath $query -MaxEvents 201 -ErrorAction Stop)
} catch {
  if ($_.FullyQualifiedErrorId -notlike 'NoMatchingEventsFound,*') { exit 1 }
  $records = @()
}
if ($records.Count -gt 200) { Write-Output 'inconclusive'; exit 0 }
$matchesFound = 0
foreach ($record in $records) {
  $xml = [xml]$record.ToXml()
  $dataFields = $xml.Event.EventData.Data
  $field = 'AppName'
  if ($record.Id -eq 1001) {
    # P1 is not an executable for arbitrary WER signatures.
    $types = @($dataFields | Where-Object { $_.Name -eq 'EventName' })
    if ($types.Count -ne 1 -or $types[0].InnerText -notin 'APPCRASH','BEX','BEX64','AppHangB1') {
      Write-Output 'inconclusive'; exit 0
    }
    $field = 'P1'
  }
  $names = @($dataFields | Where-Object { $_.Name -eq $field })
  if ($names.Count -ne 1 -or $names[0].InnerText -notmatch '^[^\\/:]+\.exe$') {
    Write-Output 'inconclusive'; exit 0
  }
  if ([string]::Equals($names[0].InnerText, 'Roomtrail.exe', [StringComparison]::OrdinalIgnoreCase)) {
    $matchesFound++
  }
}
Write-Output "$($records.Count):$matchesFound"
`;
  try {
    const output = run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", probe],
      { encoding: "utf8", timeout: 5000, maxBuffer: 8192, stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (output === "inconclusive") return { status: output };
    const counts = /^(\d{1,3}):(\d{1,3})$/.exec(output);
    if (!counts) return unavailable;
    const candidates = Number(counts[1]);
    const roomtrail = Number(counts[2]);
    if (candidates > 200 || roomtrail > candidates) return unavailable;
    return { status: "observed", candidates, roomtrail };
  } catch {
    return unavailable;
  }
}

module.exports = { countEntries, reportingSnapshot, publicInventory, reportingConfiguration, applicationEvents };
