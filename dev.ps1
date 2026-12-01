$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$pythonExe = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $pythonExe)) {
    $pythonExe = "python"
}

Write-Host "Menyalakan Backend (http://127.0.0.1:8000) dan Frontend (http://localhost:5173)..." -ForegroundColor Cyan

$backend = Start-Process -PassThru -NoNewWindow `
    -FilePath $pythonExe `
    -ArgumentList "-m", "uvicorn", "app.main:app", "--reload", "--reload-dir", "app"

try {
    npm --prefix (Join-Path $root "frontend") run dev
}
finally {
    if ($backend -and -not $backend.HasExited) {
        Stop-Process -Id $backend.Id -Force -ErrorAction SilentlyContinue
    }
}
