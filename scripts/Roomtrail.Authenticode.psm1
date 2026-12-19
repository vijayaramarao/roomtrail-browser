# SPDX-License-Identifier: GPL-3.0-or-later

function Test-RoomtrailAuthenticodeState {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)]
    [object]$Signature,

    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$ExpectedSubject,

    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$ExpectedTimestampSubject
  )

  if ([string]$Signature.Status -ne "Valid") {
    throw "Authenticode signature is not trusted and valid (status: $($Signature.Status))."
  }

  if ([string]$Signature.SignatureType -ne "Authenticode") {
    throw "The file does not have an embedded Authenticode signature."
  }

  if ($null -eq $Signature.SignerCertificate) {
    throw "Authenticode signer certificate is missing."
  }

  $actualSubject = [string]$Signature.SignerCertificate.Subject
  if ($actualSubject -cne $ExpectedSubject) {
    throw "Authenticode publisher subject does not match the approved subject."
  }

  if ($null -eq $Signature.TimeStamperCertificate -or
      [string]::IsNullOrWhiteSpace([string]$Signature.TimeStamperCertificate.Subject)) {
    throw "Authenticode timestamp countersignature certificate is missing."
  }

  $actualTimestampSubject = [string]$Signature.TimeStamperCertificate.Subject
  if ($actualTimestampSubject -cne $ExpectedTimestampSubject) {
    throw "Authenticode timestamp subject does not match the approved subject."
  }

  [pscustomobject]@{
    Status = "Valid"
    Subject = $actualSubject
    TimestampSubject = $actualTimestampSubject
  }
}

Export-ModuleMember -Function Test-RoomtrailAuthenticodeState
