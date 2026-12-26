$base = Split-Path -Parent $PSScriptRoot
$logs = "$base\logs"
Write-Host "=== STATUS PEPPER OFERTAS (LOCALHOST) ===" -ForegroundColor Cyan
$c3000 = Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction SilentlyContinue
$c4320 = Get-NetTCPConnection -State Listen -LocalPort 4320 -ErrorAction SilentlyContinue
Write-Host ("Painel (3000):   " + ($(if ($c3000) { "ONLINE" } else { "OFFLINE" }))) -ForegroundColor ($(if ($c3000) { "Green" } else { "Red" }))
Write-Host ("WhatsApp (4320): " + ($(if ($c4320) { "ONLINE" } else { "OFFLINE" }))) -ForegroundColor ($(if ($c4320) { "Green" } else { "Red" }))
if ($c4320 -and (Test-Path "$base\dados\segredo-interno")) {
    $tok = (Get-Content -Raw "$base\dados\segredo-interno").Trim()
    try {
        $r = Invoke-RestMethod -Uri "http://127.0.0.1:4320/status" -Headers @{ "x-whatsapp-token" = $tok } -TimeoutSec 4
        Write-Host ("Estado WhatsApp: " + ($r | ConvertTo-Json -Compress)) -ForegroundColor Gray
    } catch {
        Write-Host "Nao foi possivel consultar /status do WhatsApp." -ForegroundColor Yellow
    }
}
Write-Host ""
Write-Host "--- Ultimas linhas painel.log ---"
if (Test-Path "$logs\painel.log") { Get-Content "$logs\painel.log" -Tail 8 }
Write-Host "--- Ultimas linhas whatsapp.log ---"
if (Test-Path "$logs\whatsapp.log") { Get-Content "$logs\whatsapp.log" -Tail 8 }
