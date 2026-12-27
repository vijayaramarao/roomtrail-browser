# SPDX-License-Identifier: GPL-3.0-or-later
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/windows-release.ps1"
$digest = 'a' * 64
$approval = @{ version = '0.10.0'; channel = 'testing-preview'; sha256 = $digest }
Assert-RoomtrailUpdate $approval '0.9.9' '0.10.0' $digest
function Require-Rejection([scriptblock]$Case) {
  try { & $Case } catch { return }
  throw "Accepted invalid release: $Case"
}
foreach ($current in '0.10.0','0.11.0','0.9','0.09.0','65536.0.0','0.9.0-beta') {
  Require-Rejection { Assert-RoomtrailUpdate $approval $current '0.10.0' $digest }
}
Require-Rejection { Assert-RoomtrailUpdate $approval '0.9.9' '0.10.01' $digest }
Require-Rejection { Assert-RoomtrailUpdate $approval '0.9.9' '0.10.0' ('b' * 64) }
$approval.channel = 'stable'
Require-Rejection { Assert-RoomtrailUpdate $approval '0.9.9' '0.10.0' $digest }
