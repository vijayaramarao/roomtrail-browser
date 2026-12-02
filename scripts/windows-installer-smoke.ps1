$ErrorActionPreference = "Stop"

$installer = Get-ChildItem -Path "release/Roomtrail-*-Setup.exe" -File | Select-Object -First 1
if (-not $installer) { throw "NSIS installer was not found in release/." }

$installDir = Join-Path $env:RUNNER_TEMP "roomtrail-installer-smoke"
if (Test-Path $installDir) { Remove-Item -LiteralPath $installDir -Recurse -Force }

$packagePath = Join-Path $PWD "package.json"
$lockPath = Join-Path $PWD "package-lock.json"
$originalPackage = [System.IO.File]::ReadAllText($packagePath)
$originalLock = [System.IO.File]::ReadAllText($lockPath)
$oldVersion = (ConvertFrom-Json $originalPackage).version
$oldInstallerName = $installer.Name
$installerBackup = Join-Path $env:RUNNER_TEMP $oldInstallerName
Copy-Item -LiteralPath $installer.FullName -Destination $installerBackup -Force
$encoding = [System.Text.UTF8Encoding]::new($false)

function Invoke-Installer([string]$Path, [string[]]$Arguments) {
  $process = Start-Process -FilePath $Path -ArgumentList $Arguments -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw "Installer process failed with exit code $($process.ExitCode)." }
}

try {
  Invoke-Installer $installerBackup @("/S", "/D=$installDir")
  $app = Join-Path $installDir "Roomtrail.exe"
  if (-not (Test-Path $app)) { throw "Roomtrail.exe was not installed to the expected directory." }
  $installedVersion = (Get-Item -LiteralPath $app).VersionInfo.ProductVersion
  if (-not $installedVersion.StartsWith($oldVersion)) {
    throw "Expected installed version $oldVersion, found $installedVersion."
  }

  & npm.cmd version patch --no-git-tag-version --ignore-scripts
  if ($LASTEXITCODE -ne 0) { throw "Could not prepare the newer test package version." }
  $newVersion = (Get-Content -Path $packagePath -Raw | ConvertFrom-Json).version
  if ([version]$newVersion -le [version]$oldVersion) { throw "The test package version did not increase." }

  & npm.cmd run dist:win
  if ($LASTEXITCODE -ne 0) { throw "Could not build the newer NSIS upgrade package." }
  $upgradeInstaller = Get-ChildItem -Path "release/Roomtrail-$newVersion-Setup.exe" -File
  Invoke-Installer $upgradeInstaller.FullName @("/S", "/D=$installDir")
  if (-not (Test-Path $app)) { throw "Roomtrail.exe is missing after upgrading." }
  $upgradedVersion = (Get-Item -LiteralPath $app).VersionInfo.ProductVersion
  if (-not $upgradedVersion.StartsWith($newVersion)) {
    throw "Expected upgraded version $newVersion, found $upgradedVersion."
  }

  $uninstaller = Get-ChildItem -Path $installDir -Filter "*uninstall*.exe" -File -Recurse | Select-Object -First 1
  if (-not $uninstaller) { throw "NSIS uninstaller was not found in the installed directory." }
  Invoke-Installer $uninstaller.FullName @("/S")
  if (Test-Path $app) { throw "Roomtrail.exe remains after uninstall." }

  Write-Output "NSIS install $oldVersion -> upgrade $newVersion -> uninstall checks passed."
}
finally {
  [System.IO.File]::WriteAllText($packagePath, $originalPackage, $encoding)
  [System.IO.File]::WriteAllText($lockPath, $originalLock, $encoding)
  Get-ChildItem -Path "release/Roomtrail-*-Setup.exe" -File -ErrorAction SilentlyContinue | Remove-Item -Force
  New-Item -ItemType Directory -Path "release" -Force | Out-Null
  Copy-Item -LiteralPath $installerBackup -Destination (Join-Path $PWD "release/$oldInstallerName") -Force
  if (Test-Path $installDir) { Remove-Item -LiteralPath $installDir -Recurse -Force }
  Remove-Item -LiteralPath $installerBackup -Force
}
