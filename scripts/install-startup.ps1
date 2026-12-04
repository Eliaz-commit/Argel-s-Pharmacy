# Run once on the counter PC, in PowerShell, from the project folder (after pnpm install and pnpm build):
#   powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1
# It makes the Pharmacy POS start by itself, hidden, when this Windows user logs on (also after a power cut),
# and stops the PC from sleeping while plugged in, so the owner can always reach it.

$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw "Node.js is not installed, or not on PATH. Install Node 24, then run this again." }
if (-not (Test-Path (Join-Path $root ".next\BUILD_ID"))) { throw "Build the app first: pnpm install, then pnpm build." }
$next = Join-Path $root "node_modules\next\dist\bin\next"
if (-not (Test-Path $next)) { throw "Install the app first: pnpm install, then pnpm build." }

# conhost --headless runs node with no console window. Listen on all addresses so other devices
# in the store (and Tailscale) can reach it.
$conhost = Join-Path $env:SystemRoot "System32\conhost.exe"
$action = New-ScheduledTaskAction -Execute $conhost -Argument "--headless `"$node`" `"$next`" start -H 0.0.0.0 -p 8000" `
    -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -Hidden -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "TitoPOS" -Action $action -Trigger $trigger -Settings $settings `
    -Description "Pharmacy POS server (http://localhost:8000)" -Force | Out-Null

powercfg /change standby-timeout-ac 0

Write-Host "Done. The POS starts when $env:USERNAME logs on, and the PC will not sleep while plugged in."
Write-Host "Start it now with:  Start-ScheduledTask -TaskName TitoPOS   then open http://localhost:8000"
