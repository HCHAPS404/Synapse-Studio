# Runs the desktop app in development.
# The Python environment (with Qt) lives under %LOCALAPPDATA%: on some PCs Chromium's
# sandboxed renderer cannot load Qt's DLLs from another drive and every page crashes
# (seen on D:\ on 2026-12-04, exit 0xC0000135). The sandbox stays on.
param([switch]$Sync)
$ErrorActionPreference = "Stop"
$env:UV_PROJECT_ENVIRONMENT = Join-Path $env:LOCALAPPDATA "synapse-desktop\venv"
if ($Sync -or -not (Test-Path (Join-Path $env:UV_PROJECT_ENVIRONMENT "Scripts\python.exe"))) {
    uv sync --project $PSScriptRoot
}
uv run --project $PSScriptRoot synapse-desktop @args
