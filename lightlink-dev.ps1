$ErrorActionPreference = "Stop"

$repoRoot = $PSScriptRoot
$rekordboxStreamDir = Join-Path $repoRoot "rekordbox_stream"
$showcontrolDir = Join-Path $repoRoot "showcontrol"

Set-Location $rekordboxStreamDir
cargo build --release

# Electron app handles everything: bridge server, rkbx_link, and UI
Set-Location $showcontrolDir
npm run dev
