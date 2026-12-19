# SPDX-License-Identifier: GPL-3.0-or-later
$ErrorActionPreference = "Stop"
$module = Join-Path $PSScriptRoot "Roomtrail.Authenticode.psm1"
Import-Module $module -Force

$expectedSubject = "CN=VijayaRamarao BANDLA Test Fixture, O=Roomtrail Test Fixture, C=AU"
$expectedTimestampSubject = "CN=Roomtrail Synthetic Timestamp Fixture"

function New-SyntheticSignature {
  param(
    [string]$Status = "Valid",
    [object]$SignerCertificate = ([pscustomobject]@{ Subject = $expectedSubject }),
    [object]$TimeStamperCertificate = ([pscustomobject]@{ Subject = $expectedTimestampSubject })
  )
  [pscustomobject]@{
    Status = $Status
    SignatureType = "Authenticode"
    SignerCertificate = $SignerCertificate
    TimeStamperCertificate = $TimeStamperCertificate
  }
}

function Invoke-SyntheticEvaluation {
  param(
    [Parameter(Mandatory = $true)]
    [object]$Signature
  )
  Test-RoomtrailAuthenticodeState -Signature $Signature -ExpectedSubject $expectedSubject -ExpectedTimestampSubject $expectedTimestampSubject
}

function Assert-Rejected {
  param(
    [Parameter(Mandatory = $true)]
    [object]$Signature,
    [Parameter(Mandatory = $true)]
    [string]$Case
  )
  try {
    Invoke-SyntheticEvaluation -Signature $Signature | Out-Null
  } catch {
    return
  }
  throw "Expected rejection for synthetic case: $Case"
}

$accepted = Invoke-SyntheticEvaluation -Signature (New-SyntheticSignature)
if ($accepted.Status -ne "Valid" -or $accepted.Subject -cne $expectedSubject) {
  throw "Expected the complete valid synthetic signature to pass."
}

Assert-Rejected -Signature (New-SyntheticSignature -Status "NotSigned" -SignerCertificate $null -TimeStamperCertificate $null) -Case "missing signature"
Assert-Rejected -Signature (New-SyntheticSignature -Status "HashMismatch") -Case "invalid signature"
Assert-Rejected -Signature (New-SyntheticSignature -Status "UnknownError") -Case "untrusted signature"
Assert-Rejected -Signature (New-SyntheticSignature -SignerCertificate $null) -Case "missing signer certificate"
$catalogSignature = New-SyntheticSignature
$catalogSignature.SignatureType = "Catalog"
Assert-Rejected -Signature $catalogSignature -Case "non-embedded catalog signature"
Assert-Rejected -Signature (New-SyntheticSignature -SignerCertificate ([pscustomobject]@{ Subject = "CN=Wrong Test Publisher" })) -Case "wrong publisher subject"
Assert-Rejected -Signature (New-SyntheticSignature -TimeStamperCertificate $null) -Case "missing timestamp"
Assert-Rejected -Signature (New-SyntheticSignature -TimeStamperCertificate ([pscustomobject]@{ Subject = "" })) -Case "empty timestamp certificate"
Assert-Rejected -Signature (New-SyntheticSignature -TimeStamperCertificate ([pscustomobject]@{ Subject = "CN=Wrong Timestamp Fixture" })) -Case "wrong timestamp subject"

$verifier = Join-Path $PSScriptRoot "verify-windows-authenticode.ps1"
$missingTargetRejected = $false
try {
  & $verifier -Path (Join-Path $PSScriptRoot "missing-authenticode-fixture.exe") -ExpectedSubject $expectedSubject -ExpectedTimestampSubject $expectedTimestampSubject
} catch {
  if ($_.Exception.Message -notmatch "does not exist") {
    throw
  }
  $missingTargetRejected = $true
}
if (-not $missingTargetRejected) {
  throw "Expected a missing Authenticode target to be rejected."
}

Write-Output "Authenticode state tests passed."
