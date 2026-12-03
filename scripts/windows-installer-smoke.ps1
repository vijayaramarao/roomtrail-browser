$ErrorActionPreference = "Stop"

$installer = Get-ChildItem -Path "release/Roomtrail-*-Setup.exe" -File | Select-Object -First 1
if (-not $installer) { throw "NSIS installer was not found in release/." }

$installDir = Join-Path $env:RUNNER_TEMP "roomtrail-installer-smoke"
if (Test-Path $installDir) { Remove-Item -LiteralPath $installDir -Recurse -Force }

# Electron derives the packaged app's default user-data directory from its
# package name. Hosted runners are fresh, so refusing existing sentinel paths
# protects local runs and keeps cleanup scoped to data created by this test.
$packageName = (Get-Content -LiteralPath (Join-Path $PWD "package.json") -Raw | ConvertFrom-Json).name
$profileDir = Join-Path $env:APPDATA $packageName
$profileMarker = Join-Path $profileDir ".roomtrail-installer-smoke"
$partitionDir = Join-Path $profileDir "Partitions\roomtrail_installer_smoke"
$partitionMarker = Join-Path $partitionDir "existing-site-data.txt"
$boundaryDir = Join-Path $env:APPDATA "$packageName-uninstall-boundary-$PID"
$boundaryMarker = Join-Path $boundaryDir "must-survive.txt"
$profileToken = [guid]::NewGuid().ToString()
$boundaryToken = [guid]::NewGuid().ToString()
if (Test-Path $profileDir) {
  throw "Refusing to use the existing Roomtrail profile at $profileDir."
}
if (Test-Path $boundaryDir) {
  throw "Refusing to use the existing uninstall boundary guard at $boundaryDir."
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
  New-Item -ItemType Directory -Path $partitionDir -Force | Out-Null
  New-Item -ItemType Directory -Path $boundaryDir -Force | Out-Null
  Set-Content -LiteralPath $boundaryMarker -Value $boundaryToken -NoNewline -Encoding utf8
  Set-Content -LiteralPath $profileMarker -Value $profileToken -NoNewline -Encoding utf8
  Set-Content -LiteralPath $partitionMarker -Value "existing workspace site data" -NoNewline -Encoding utf8
  $existingProfile = @{
    activeWorkspaceId = "installer-smoke-existing"
    workspaces = @(@{
      id = "installer-smoke-existing"
      name = "Existing profile"
      partition = "persist:roomtrail_installer_smoke"
      unprotectedSites = @()
      restoreTabs = $true
      savedTabs = @("https://example.test/existing-profile?retained=true")
      selectedTab = 0
    })
  } | ConvertTo-Json -Depth 5
  Set-Content -LiteralPath (Join-Path $profileDir "workspaces.json") -Value $existingProfile -NoNewline -Encoding utf8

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
  if (-not (Test-Path $profileMarker) -or (Get-Content -LiteralPath $profileMarker -Raw) -ne $profileToken) {
    throw "Uninstall did not retain the pre-existing Roomtrail profile marker."
  }
  $workspacePath = Join-Path $profileDir "workspaces.json"
  if (-not (Test-Path $workspacePath)) {
    throw "Uninstall did not retain the pre-existing workspace configuration."
  }
  $retainedProfile = Get-Content -LiteralPath $workspacePath -Raw | ConvertFrom-Json
  if ($retainedProfile.activeWorkspaceId -ne "installer-smoke-existing" -or
      $retainedProfile.workspaces[0].savedTabs[0] -ne "https://example.test/existing-profile?retained=true") {
    throw "Uninstall changed the pre-existing workspace configuration."
  }
  if (-not (Test-Path $partitionMarker) -or
      (Get-Content -LiteralPath $partitionMarker -Raw) -ne "existing workspace site data") {
    throw "Uninstall did not retain the pre-existing workspace data marker."
  }
  if (-not (Test-Path $boundaryMarker) -or (Get-Content -LiteralPath $boundaryMarker -Raw) -ne $boundaryToken) {
    throw "Uninstall changed data outside the Roomtrail profile."
  }

  Write-Output "NSIS install $oldVersion -> upgrade $newVersion -> uninstall passed; installed app files were removed and the pre-existing profile and boundary guard were retained."
}
finally {
  [System.IO.File]::WriteAllText($packagePath, $originalPackage, $encoding)
  [System.IO.File]::WriteAllText($lockPath, $originalLock, $encoding)
  Get-ChildItem -Path "release/Roomtrail-*-Setup.exe" -File -ErrorAction SilentlyContinue | Remove-Item -Force
  New-Item -ItemType Directory -Path "release" -Force | Out-Null
  Copy-Item -LiteralPath $installerBackup -Destination (Join-Path $PWD "release/$oldInstallerName") -Force
  if (Test-Path $installDir) { Remove-Item -LiteralPath $installDir -Recurse -Force }
  Remove-Item -LiteralPath $installerBackup -Force
  if ((Test-Path $profileMarker) -and (Get-Content -LiteralPath $profileMarker -Raw) -eq $profileToken) {
    Remove-Item -LiteralPath $profileDir -Recurse -Force
  }
  if ((Test-Path $boundaryMarker) -and (Get-Content -LiteralPath $boundaryMarker -Raw) -eq $boundaryToken) {
    Remove-Item -LiteralPath $boundaryDir -Recurse -Force
  }
}
