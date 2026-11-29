$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$pythonPath = Join-Path $projectRoot ".venv\Scripts\python.exe"

if (-not (Test-Path -LiteralPath $pythonPath)) {
  throw "Virtual environment python not found at $pythonPath"
}

$projectRootLower = ($projectRoot + "\").ToLowerInvariant()

$backendProcesses = @(Get-CimInstance Win32_Process | Where-Object {
  $_.Name -ieq "python.exe" -and
  $_.CommandLine -and
  $_.CommandLine.ToLowerInvariant().Contains($projectRootLower) -and
  $_.CommandLine.ToLowerInvariant().Contains("-m uvicorn") -and
  $_.CommandLine.ToLowerInvariant().Contains("--port 5000")
})

foreach ($process in $backendProcesses) {
  Write-Host "Stopping existing CargoMate backend on port 5000 (PID $($process.ProcessId))..."
  Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
}

Start-Sleep -Milliseconds 600

$foreignListener = Get-NetTCPConnection -LocalPort 5000 -ErrorAction SilentlyContinue |
  Where-Object { $_.State -eq "Listen" } |
  Select-Object -First 1

if ($foreignListener) {
  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($foreignListener.OwningProcess)" -ErrorAction SilentlyContinue
  $commandLine = if ($process -and $process.CommandLine) { $process.CommandLine } else { "Unavailable" }
  throw "Port 5000 is still in use by PID $($foreignListener.OwningProcess). Command: $commandLine"
}

& $pythonPath -m uvicorn server:application --reload --host 0.0.0.0 --port 5000
exit $LASTEXITCODE
