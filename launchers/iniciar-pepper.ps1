param([switch]$Silencioso)
$ErrorActionPreference = "Stop"
$base = Split-Path -Parent $PSScriptRoot
$logs = "$base\logs"
New-Item -ItemType Directory -Path $logs -Force | Out-Null

# Evita subir duas instancias
$busy3000 = Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction SilentlyContinue
$busy4320 = Get-NetTCPConnection -State Listen -LocalPort 4320 -ErrorAction SilentlyContinue
if ($busy3000 -or $busy4320) {
    Write-Host "Pepper Ofertas ja parece estar rodando!" -ForegroundColor Yellow
    if ($busy3000) { Write-Host "  - Painel ativo na porta 3000 (PID $($busy3000.OwningProcess | Select-Object -First 1))" }
    if ($busy4320) { Write-Host "  - WhatsApp ativo na porta 4320 (PID $($busy4320.OwningProcess | Select-Object -First 1))" }
    Write-Host "Use PARAR-PEPPER.bat se quiser reiniciar." -ForegroundColor Cyan
    exit 0
}

# Impede Windows de suspender enquanto o painel roda (opcional: manter plano de energia sem suspensao)
$segredoPath = "$base\dados\segredo-interno"
if (-not (Test-Path $segredoPath)) {
    throw "Arquivo segredo-interno nao encontrado em $segredoPath"
}
$waToken = (Get-Content -Raw $segredoPath).Trim()

# 1) Subir servico WhatsApp (Baileys)
Write-Host "[1/2] Iniciando servico WhatsApp (porta 4320)..." -ForegroundColor Cyan
$waEnv = @{
    NODE_ENV        = "production"
    TZ              = "America/Sao_Paulo"
    APP_URL         = "http://127.0.0.1:3000"
    WHATSAPP_HOST   = "127.0.0.1"
    WHATSAPP_PORT   = "4320"
    PEGA_DADOS_DIR  = "$base\dados"
    WHATSAPP_TOKEN  = $waToken
}
$waCmd = "`$env:NODE_ENV='production'; `$env:TZ='America/Sao_Paulo'; `$env:APP_URL='http://127.0.0.1:3000'; `$env:WHATSAPP_HOST='127.0.0.1'; `$env:WHATSAPP_PORT='4320'; `$env:PEGA_DADOS_DIR='$base\dados'; `$env:WHATSAPP_TOKEN='$waToken'; Set-Location '$base\estado-whatsapp'; cmd /c `"`"$base\whatsapp\node_modules\.bin\tsx.cmd`" --tsconfig `"$base\whatsapp\tsconfig.json`" `"$base\whatsapp\src\index.ts`" >> `"$logs\whatsapp.log`" 2>&1`""
$pWa = Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile", "-WindowStyle", "Hidden", "-Command", $waCmd) -PassThru
$pWa.Id | Set-Content "$logs\whatsapp.pid"

# 2) Subir Painel Next.js (porta 3000)
Write-Host "[2/2] Iniciando Painel Pepper Ofertas (http://localhost:3000)..." -ForegroundColor Cyan
$pCmd = "`$env:NODE_ENV='production'; `$env:TZ='America/Sao_Paulo'; `$env:PEGA_FUSO='America/Sao_Paulo'; `$env:PEGA_DADOS_DIR='$base\dados'; `$env:PEGA_HISTORICO_GEMINI='$base\historico-comercial\historico-gemini.json'; `$env:PEGA_HOSTS_PERMITIDOS='localhost,127.0.0.1'; `$env:NEXT_PUBLIC_APP_URL='http://localhost:3000'; `$env:WHATSAPP_URL='http://127.0.0.1:4320'; `$env:TESSDATA_PREFIX='$base\tessdata'; `$env:NEXT_TELEMETRY_DISABLED='1'; Set-Location '$base\painel'; cmd /c `"node node_modules\next\dist\bin\next start -H 127.0.0.1 -p 3000 >> `"$logs\painel.log`" 2>&1`""
$pPainel = Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile", "-WindowStyle", "Hidden", "-Command", $pCmd) -PassThru
$pPainel.Id | Set-Content "$logs\painel.pid"

Write-Host "Aguardando servicos responderem..." -ForegroundColor Gray
$okPainel = $false
$okWa = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    if (-not $okPainel) {
        try {
            $r = Invoke-WebRequest -Uri "http://127.0.0.1:3000/entrar" -UseBasicParsing -TimeoutSec 2
            if ($r.StatusCode -eq 200) { $okPainel = $true }
        } catch {}
    }
    if (-not $okWa) {
        $l = Get-NetTCPConnection -State Listen -LocalPort 4320 -ErrorAction SilentlyContinue
        if ($l) { $okWa = $true }
    }
    if ($okPainel -and $okWa) { break }
}

if ($okPainel) {
    Write-Host "Painel ONLINE: http://localhost:3000" -ForegroundColor Green
} else {
    Write-Host "Painel ainda nao respondeu — veja $logs\painel.log" -ForegroundColor Red
}
if ($okWa) {
    Write-Host "WhatsApp ONLINE na porta 4320 (log: $logs\whatsapp.log)" -ForegroundColor Green
} else {
    Write-Host "WhatsApp ainda nao subiu — veja $logs\whatsapp.log" -ForegroundColor Red
}
if ($okPainel -and -not $Silencioso) {
    Start-Process "http://localhost:3000"
}
