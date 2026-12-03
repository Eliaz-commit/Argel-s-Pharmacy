# Run once on the counter PC, in PowerShell, from the project folder:
#   powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1
# It makes the Pharmacy POS start by itself when this Windows user logs on (also after a power cut),
# and stops the PC from sleeping while plugged in, so the owner can always reach it.

$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root ".venv\Scripts\pythonw.exe"
if (-not (Test-Path $python)) {
    throw "Set up the app first (see README.md): python -m venv .venv, then .venv\Scripts\python -m pip install -r requirements.txt"
}

$action = New-ScheduledTaskAction -Execute $python -Argument "run.py" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "TitoPOS" -Action $action -Trigger $trigger -Settings $settings `
    -Description "Pharmacy POS server (http://localhost:8000)" -Force | Out-Null

powercfg /change standby-timeout-ac 0

Write-Host "Done. The POS starts when $env:USERNAME logs on, and the PC will not sleep while plugged in."
Write-Host "Start it now with:  Start-ScheduledTask -TaskName TitoPOS   then open http://localhost:8000"
