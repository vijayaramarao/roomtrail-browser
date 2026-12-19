# SPDX-License-Identifier: GPL-3.0-or-later
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string[]]$Path,

  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$ExpectedSubject,

  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$ExpectedTimestampSubject
)

$ErrorActionPreference = "Stop"
$module = Join-Path $PSScriptRoot "Roomtrail.Authenticode.psm1"
Import-Module $module -Force

foreach ($target in $Path) {
  if (-not (Test-Path -LiteralPath $target -PathType Leaf)) {
    throw "Authenticode verification target does not exist: $(Split-Path -Leaf $target)"
  }
}

foreach ($target in $Path) {
  $signature = Get-AuthenticodeSignature -LiteralPath $target
  $result = Test-RoomtrailAuthenticodeState -Signature $signature -ExpectedSubject $ExpectedSubject -ExpectedTimestampSubject $ExpectedTimestampSubject
  Write-Output "Authenticode verification passed for $(Split-Path -Leaf $target); approved publisher and timestamp subjects matched."
}
