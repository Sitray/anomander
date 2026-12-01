# Fails unless the shell's exe in the given folder carries the Common Controls v6 manifest that
# `apps/desktop/src-tauri/build.rs` embeds (`windows.manifest`): without it the app cannot start on
# Windows (STATUS_ENTRYPOINT_NOT_FOUND), and a build alone never runs the exe. CI checks the debug
# build; the release workflow checks the release build before it uploads the installer.
# Usage: pwsh scripts/check-windows-manifest.ps1 apps/desktop/src-tauri/target/<debug|release>
param([Parameter(Mandatory = $true)][string]$Folder)
$ErrorActionPreference = 'Stop'

$mt = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\mt.exe" | Sort-Object FullName | Select-Object -Last 1
if (-not $mt) { throw 'mt.exe not found in the Windows SDK' }
$exes = Get-ChildItem (Join-Path $Folder '*.exe') | Where-Object { $_.Name -in 'anomander-desktop.exe', 'ANOMANDER.exe' }
if (-not $exes) { Get-ChildItem (Join-Path $Folder '*.exe'); throw "no app exe in $Folder" }
$out = Join-Path ([System.IO.Path]::GetTempPath()) 'anomander-manifest.xml'
foreach ($exe in $exes) {
  & $mt.FullName -nologo "-inputresource:$($exe.FullName);#1" "-out:$out"
  if ($LASTEXITCODE -ne 0) { throw "$($exe.Name) has no manifest" }
  if (-not (Select-String -Path $out -Pattern 'Microsoft.Windows.Common-Controls' -Quiet)) { throw "$($exe.Name) lacks Common Controls v6" }
  Write-Output "$($exe.Name): Common Controls v6 manifest present"
  Remove-Item $out
}
