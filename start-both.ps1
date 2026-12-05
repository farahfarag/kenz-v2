# Starts the backend (port 8000) and the web (port 5173) in two new windows.
# First it frees ONLY those two ports (old server windows left running), then starts both.
$root = $PSScriptRoot
Write-Host "Project folder: $root"

function Get-PortPids($port) {
  $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  if ($c) { return @($c | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 4 }) }
  return @()
}

$cleaned = @()
foreach ($port in 5173, 8000) {
  foreach ($procId in (Get-PortPids $port)) {
    $name = (Get-Process -Id $procId -ErrorAction SilentlyContinue).ProcessName
    # the old dev server's launcher (python/node/cmd) can respawn it, so stop it too
    $parent = (Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction SilentlyContinue).ParentProcessId
    $pname = if ($parent) { (Get-Process -Id $parent -ErrorAction SilentlyContinue).ProcessName } else { $null }
    if ($parent -and $pname -in @('python', 'node', 'cmd')) { & taskkill.exe /F /T /PID $parent *> $null }
    & taskkill.exe /F /T /PID $procId *> $null
    $cleaned += "port $port ($name)"
  }
}
if ($cleaned.Count -gt 0) {
  Write-Host ("Cleaned old servers: " + ($cleaned -join ', '))
  for ($i = 0; $i -lt 10; $i++) {
    if (((Get-PortPids 5173).Count + (Get-PortPids 8000).Count) -eq 0) { break }
    Start-Sleep -Milliseconds 500
  }
} else {
  Write-Host "Ports 5173 and 8000 are free."
}

# a killed dev server can leave a stale lock record that blocks the next start
Remove-Item "$root\web\node_modules\.vite\lock\*.json" -Force -ErrorAction SilentlyContinue

$apiBusy = (Get-PortPids 8000).Count -gt 0
$webBusy = (Get-PortPids 5173).Count -gt 0

if ($apiBusy) {
  Write-Host "Port 8000 is still busy, backend not started. Close all black windows or restart the PC, then run this again." -ForegroundColor Red
} else {
  Start-Process powershell -ArgumentList "-NoExit","-Command","Set-Location '$root\api'; .\.venv\Scripts\python.exe -m uvicorn main:app --reload"
}
if ($webBusy) {
  Start-Process powershell -ArgumentList "-NoExit","-Command","Write-Host 'Port 5173 is still busy, web not started. Close all black windows or restart the PC, then run start-both.ps1 again.' -ForegroundColor Red"
} else {
  Start-Process powershell -ArgumentList "-NoExit","-Command","Set-Location '$root\web'; npm.cmd run dev"
}
Write-Host "Started. Open http://localhost:5173 in Chrome in about 10 seconds."
