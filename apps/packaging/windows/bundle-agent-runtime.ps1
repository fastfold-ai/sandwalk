# Bundle a relocatable CPython and install the Sandwalk CLI into it.
# The desktop installer copies this tree next to sandwalk-desktop.exe.
#
# Usage (from the repo root):
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/packaging/windows/bundle-agent-runtime.ps1
param(
    [string]$Dest = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
if (-not $Dest) {
    $Dest = Join-Path $RepoRoot "apps\local-web\src-tauri\runtime"
}
$Cli = Join-Path $RepoRoot "cli"

$uv = Get-Command uv -ErrorAction SilentlyContinue
if (-not $uv) {
    $fallback = Join-Path $env:USERPROFILE ".local\bin\uv.exe"
    if (Test-Path $fallback) { $uv = $fallback } else { throw "uv is required" }
} else {
    $uv = $uv.Source
}

Write-Host "==> install CPython 3.12"
& $uv python install 3.12
$python = & $uv python find 3.12
if (-not $python) { throw "uv python find 3.12 failed" }
$prefix = Split-Path $python -Parent
if (-not (Test-Path (Join-Path $prefix "python.exe"))) {
    $prefix = Split-Path $prefix -Parent
}
if (-not (Test-Path (Join-Path $prefix "python.exe"))) {
    throw "could not find a CPython prefix for $python"
}
Write-Host "prefix: $prefix"

if (Test-Path $Dest) { Remove-Item -Recurse -Force $Dest }
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
Copy-Item -Recurse -Force (Join-Path $prefix "*") $Dest
$runtimePy = Join-Path $Dest "python.exe"
if (-not (Test-Path $runtimePy)) { throw "runtime python.exe missing" }

Write-Host "==> install sandwalk into runtime"
Push-Location $Cli
& $uv pip install --python $runtimePy --break-system-packages --link-mode=copy .
if ($LASTEXITCODE -ne 0) { throw "uv pip install failed ($LASTEXITCODE)" }
Pop-Location

Write-Host "==> smoke"
& $runtimePy -c "import cli, fastapi; print('ok')"
if ($LASTEXITCODE -ne 0) { throw "import smoke failed" }
& $runtimePy -m cli --version
Write-Host "OK $runtimePy"
