# SPDX-License-Identifier: GPL-3.0-or-later
param([Parameter(Mandatory)][string]$TrustedApproval,
      [Parameter(Mandatory)][string]$InstalledApp)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/windows-release.ps1"
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
Assert-RoomtrailVersion $version
$root = 'release/public'
$setup = "Roomtrail-$version-Setup.exe"
Confirm-RoomtrailUpdate -Installer "$root/$setup" -InstalledApp $InstalledApp -TrustedApproval $TrustedApproval
$approval = Get-Content -LiteralPath $TrustedApproval -Raw | ConvertFrom-Json
& "$PSScriptRoot/verify-windows-authenticode.ps1" -Path 'release/win-unpacked/Roomtrail.exe' -ExpectedSubject $approval.publisher -ExpectedTimestampSubject $approval.timestamp
$revision = git rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Missing revision.' }
$tag = "testing-preview-v$version"
$tagRevision = git rev-parse --verify "refs/tags/$tag^{commit}"
if ($LASTEXITCODE -ne 0 -or $tagRevision -cne $revision) { throw "Missing or mismatched local release tag." }
$changes = git status --porcelain --untracked-files=no
if ($LASTEXITCODE -ne 0 -or $changes) { throw "Expected clean tracked release tree." }
if ((Get-Item -LiteralPath "release/win-unpacked/Roomtrail.exe").VersionInfo.ProductVersion -cne $version) { throw "Packaged app version mismatch." }
Show-RoomtrailDraft -Version $version -Revision $revision
