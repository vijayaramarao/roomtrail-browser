# SPDX-License-Identifier: GPL-3.0-or-later
# Dot-source from a trusted checkout. No network, installation or signing.
function Assert-RoomtrailVersion([string]$Value) {
  if ($Value -cnotmatch '\A(0|[1-9][0-9]{0,4})(\.(0|[1-9][0-9]{0,4})){2}\z' -or
      ($Value.Split('.') | Where-Object { [int]$_ -gt 65535 })) {
    throw "Invalid three-part Windows release version."
  }
}

function Assert-RoomtrailUpdate($Approval, [string]$Current, [string]$ProductVersion, [string]$Digest) {
  Assert-RoomtrailVersion $Current
  Assert-RoomtrailVersion $Approval.version
  if ($Approval.channel -isnot [string] -or $Approval.channel -cne 'testing-preview') {
    throw "Wrong release channel."
  }
  if ([version]$Approval.version -le [version]$Current) { throw "Not a newer version." }
  if ($ProductVersion -cne $Approval.version) { throw "Wrong embedded version." }
  if ($Approval.sha256 -isnot [string] -or $Digest -notmatch '\A[a-f0-9]{64}\z' -or
      $Digest -ne $Approval.sha256) { throw "Installer checksum mismatch." }
}

function Confirm-RoomtrailUpdate {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$InstalledApp,
    [Parameter(Mandatory)][string]$TrustedApproval
  )
  $ErrorActionPreference = 'Stop'
  $approval = Get-Content -LiteralPath $TrustedApproval -Raw | ConvertFrom-Json -NoEnumerate
  if ($approval -isnot [pscustomobject]) { throw "Expected one approval object." }
  foreach ($field in "version","publisher","timestamp") {
    if ($approval.$field -isnot [string] -or [string]::IsNullOrWhiteSpace($approval.$field)) { throw "Invalid approval field: $field" }
  }
  $file = Get-Item -LiteralPath $Installer
  $current = Get-Item -LiteralPath $InstalledApp
  if ($current.Name -cne 'Roomtrail.exe' -or $file.Name -cne "Roomtrail-$($approval.version)-Setup.exe") {
    throw "Unexpected file name."
  }
  $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
  Assert-RoomtrailUpdate $approval $current.VersionInfo.ProductVersion $file.VersionInfo.ProductVersion $hash
  & "$PSScriptRoot/verify-windows-authenticode.ps1" -Path $file.FullName -ExpectedSubject $approval.publisher -ExpectedTimestampSubject $approval.timestamp
  Write-Output "Verified testing-preview $($approval.version); no installer launched."
}

# Print only after verifying the exact files named in the proposal.
function Show-RoomtrailDraft([string]$Version, [string]$Revision) {
  Assert-RoomtrailVersion $Version
  $root = 'release/public'
  $setup = "Roomtrail-$Version-Setup.exe"
  $tag = "testing-preview-v$Version"
  python "$PSScriptRoot/verify-candidate.py" $root --signed
  if ($LASTEXITCODE -ne 0) { throw 'Invalid signed candidate.' }
  $repo = 'vijayaramarao/roomtrail-browser'
  $assets = @($setup, "Roomtrail-$version-sources.zip", 'RELEASE-NOTES.md', 'SHA256SUMS.txt')
  Write-Output "Check protected tag $tag resolves to $revision before separate draft approval."
  $paths = ($assets | ForEach-Object { "$root/$_" }) -join ' '
  Write-Output "gh release create $tag --repo $repo --title $tag --verify-tag --draft --prerelease --notes-file $root/RELEASE-NOTES.md $paths"
  foreach ($asset in $assets) {
    Write-Output "https://github.com/$repo/releases/download/$tag/$asset"
  }
}
