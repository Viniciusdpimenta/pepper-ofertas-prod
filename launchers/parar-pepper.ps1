$base = Split-Path -Parent $PSScriptRoot
$logs = "$base\logs"
foreach ($port in @(3000, 4320)) {
    $conns = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
    foreach ($c in $conns) {
        try {
            Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
            Write-Host "Parado processo na porta $port (PID $($c.OwningProcess))" -ForegroundColor Green
        } catch {}
    }
}
foreach ($name in @("painel", "whatsapp")) {
    $pidFile = "$logs\$name.pid"
    if (Test-Path $pidFile) {
        $pidVal = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
        if ($pidVal -match '^\d+$') {
            Stop-Process -Id ([int]$pidVal) -Force -ErrorAction SilentlyContinue
        }
        Remove-Item -Force $pidFile -ErrorAction SilentlyContinue
    }
}
Write-Host "Pepper Ofertas (localhost) parado." -ForegroundColor Cyan
