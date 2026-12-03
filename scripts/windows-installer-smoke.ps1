$ErrorActionPreference = "Stop"

$installer = Get-ChildItem -Path "release/Roomtrail-*-Setup.exe" -File | Select-Object -First 1
if (-not $installer) { throw "NSIS installer was not found in release/." }

$installDir = Join-Path $env:RUNNER_TEMP "roomtrail-installer-smoke"
if (Test-Path $installDir) { Remove-Item -LiteralPath $installDir -Recurse -Force }

# Electron's default userData path uses the packaged product name. Keep this
# separate from the custom install directory so the test exercises the NSIS
# app-data policy rather than merely checking files beside the executable.
$profileDir = Join-Path $env:APPDATA "Roomtrail"
$profileSentinel = Join-Path $profileDir "workspaces.json"
$partitionSentinel = Join-Path $profileDir "Partitions\space_uninstall_retention\Local Storage\leveldb\retention-sentinel.txt"
$boundaryDir = Join-Path $env:APPDATA "Roomtrail-uninstall-boundary-$PID"
$boundarySentinel = Join-Path $boundaryDir "must-survive.txt"
$profileContents = '{"activeWorkspaceId":"uninstall-retention","workspaces":[{"id":"uninstall-retention","name":"Retention test","partition":"persist:space_uninstall_retention"}]}'
$partitionContents = "representative Chromium partition data"
$boundaryContents = "outside the Roomtrail profile"

if (Test-Path $profileDir) { throw "Refusing to overwrite an existing Roomtrail profile at $profileDir." }
if (Test-Path $boundaryDir) { throw "Refusing to overwrite the uninstall boundary guard at $boundaryDir." }
New-Item -ItemType Directory -Path (Split-Path $partitionSentinel) -Force | Out-Null
New-Item -ItemType Directory -Path $boundaryDir -Force | Out-Null
Set-Content -LiteralPath $profileSentinel -Value $profileContents -Encoding utf8NoBOM -NoNewline
Set-Content -LiteralPath $partitionSentinel -Value $partitionContents -Encoding utf8NoBOM -NoNewline
Set-Content -LiteralPath $boundarySentinel -Value $boundaryContents -Encoding utf8NoBOM -NoNewline

$normalizedInstallDir = [System.IO.Path]::GetFullPath($installDir).TrimEnd('\') + '\'
$normalizedProfileDir = [System.IO.Path]::GetFullPath($profileDir).TrimEnd('\') + '\'
if ($normalizedProfileDir.StartsWith($normalizedInstallDir, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "The profile retention check must be outside the installation directory."
}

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
  $appArchive = Join-Path $installDir "resources\app.asar"
  if (-not (Test-Path $app)) { throw "Roomtrail.exe was not installed to the expected directory." }
  if (-not (Test-Path $appArchive)) { throw "resources/app.asar was not installed to the expected directory." }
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
  if (Test-Path $appArchive) { throw "resources/app.asar remains after uninstall." }
  if ((Get-Content -LiteralPath $profileSentinel -Raw) -cne $profileContents) {
    throw "Uninstall removed or changed the Roomtrail workspace profile sentinel."
  }
  if ((Get-Content -LiteralPath $partitionSentinel -Raw) -cne $partitionContents) {
    throw "Uninstall removed or changed the Roomtrail partition sentinel."
  }
  if ((Get-Content -LiteralPath $boundarySentinel -Raw) -cne $boundaryContents) {
    throw "Uninstall removed or changed data outside the Roomtrail profile."
  }

  Write-Output "NSIS install $oldVersion -> upgrade $newVersion -> uninstall passed; install files were removed and profile data was retained."
}
finally {
  [System.IO.File]::WriteAllText($packagePath, $originalPackage, $encoding)
  [System.IO.File]::WriteAllText($lockPath, $originalLock, $encoding)
  Get-ChildItem -Path "release/Roomtrail-*-Setup.exe" -File -ErrorAction SilentlyContinue | Remove-Item -Force
  New-Item -ItemType Directory -Path "release" -Force | Out-Null
  Copy-Item -LiteralPath $installerBackup -Destination (Join-Path $PWD "release/$oldInstallerName") -Force
  if (Test-Path $installDir) { Remove-Item -LiteralPath $installDir -Recurse -Force }
  if (Test-Path $profileDir) { Remove-Item -LiteralPath $profileDir -Recurse -Force }
  if (Test-Path $boundaryDir) { Remove-Item -LiteralPath $boundaryDir -Recurse -Force }
  Remove-Item -LiteralPath $installerBackup -Force
}
