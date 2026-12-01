$ErrorActionPreference = "Stop"

$installer = Get-ChildItem -Path "release/Roomtrail-*-Setup.exe" -File | Select-Object -First 1
if (-not $installer) { throw "NSIS installer was not found in release/." }

$installDir = Join-Path $env:RUNNER_TEMP "roomtrail-installer-smoke"
if (Test-Path $installDir) { Remove-Item -LiteralPath $installDir -Recurse -Force }

function Invoke-Installer([string]$Path, [string[]]$Arguments) {
  $process = Start-Process -FilePath $Path -ArgumentList $Arguments -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw "Installer process failed with exit code $($process.ExitCode)." }
}

Invoke-Installer $installer.FullName @("/S", "/D=$installDir")
$app = Join-Path $installDir "Roomtrail.exe"
if (-not (Test-Path $app)) { throw "Roomtrail.exe was not installed to the expected directory." }

Invoke-Installer $installer.FullName @("/S", "/D=$installDir")
if (-not (Test-Path $app)) { throw "Roomtrail.exe is missing after reinstalling over the existing installation." }

$uninstaller = Get-ChildItem -Path $installDir -Filter "*uninstall*.exe" -File -Recurse | Select-Object -First 1
if (-not $uninstaller) { throw "NSIS uninstaller was not found in the installed directory." }
Invoke-Installer $uninstaller.FullName @("/S")
if (Test-Path $app) { throw "Roomtrail.exe remains after uninstall." }

Write-Output "NSIS install, same-version reinstall, and uninstall checks passed."
