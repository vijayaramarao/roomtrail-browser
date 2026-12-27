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
python scripts/verify-candidate.py $root --signed
if ($LASTEXITCODE -ne 0) { throw 'Invalid signed candidate.' }
$revision = git rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Missing revision.' }
$tag = "testing-preview-v$version"
$repo = 'vijayaramarao/roomtrail-browser'
$assets = @($setup, "Roomtrail-$version-sources.zip", 'RELEASE-NOTES.md', 'SHA256SUMS.txt')
$tagRevision = git rev-parse --verify "refs/tags/$tag^{commit}"
if ($LASTEXITCODE -ne 0 -or $tagRevision -cne $revision) { throw "Missing or mismatched local release tag." }
$changes = git status --porcelain --untracked-files=no
if ($LASTEXITCODE -ne 0 -or $changes) { throw "Expected clean tracked release tree." }
if ((Get-Item -LiteralPath "release/win-unpacked/Roomtrail.exe").VersionInfo.ProductVersion -cne $version) { throw "Packaged app version mismatch." }
Write-Output "Check protected tag $tag resolves to $revision before separate draft approval."
$paths = ($assets | ForEach-Object { "$root/$_" }) -join ' '
Write-Output "gh release create $tag --repo $repo --verify-tag --draft --prerelease --notes-file $root/RELEASE-NOTES.md $paths"
foreach ($asset in $assets) {
  Write-Output "https://github.com/$repo/releases/download/$tag/$asset"
}
