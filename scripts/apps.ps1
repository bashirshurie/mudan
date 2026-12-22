param(
    [Parameter(Mandatory)][ValidateSet('start','stop','restart','check','backend')]
    [string] $Action
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$state = Join-Path $root '.local'
$node = (Get-Command node.exe).Source
$server = Join-Path $root 'apps\server'
$shop = Join-Path $root 'apps\storefront'
$env:VENDURE_DISABLE_TELEMETRY = 'true'
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:NODE_ENV = 'production'
New-Item -Path $state -ItemType Directory -Force | Out-Null

function Get-MudanProcess([string] $name) {
    $record = Join-Path $state "$name.json"
    if (Test-Path -LiteralPath $record) {
        $saved = Get-Content -Raw -LiteralPath $record | ConvertFrom-Json
        $p = Get-Process -Id $saved.id -ErrorAction SilentlyContinue
        if ($p -and $p.Path -eq $node -and $p.StartTime.ToUniversalTime().Ticks.ToString() -eq $saved.started) {
            return $p
        }
    }
}

function Start-MudanProcess([string] $name, [string] $dir, [string] $entry, [string] $options = '', [int] $port = 0) {
    if (Get-MudanProcess $name) { return }
    if ($port -and [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $port) {
        throw "Port $port is already occupied. No unrelated process was stopped."
    }
    $program = (Resolve-Path -LiteralPath (Join-Path $dir $entry)).Path
    $p = Start-Process -FilePath $node -WorkingDirectory $dir -ArgumentList ("`"$program`" $options") -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $state "$name.log") -RedirectStandardError (Join-Path $state "$name.err.log")
    if (!$p.HasExited) { $p.PriorityClass='BelowNormal' }
    @{id=$p.Id; started=$p.StartTime.ToUniversalTime().Ticks.ToString()} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $state "$name.json") -Encoding ASCII
    Write-Output "Started MUDAN $name with PID $($p.Id)"
}

function Wait-MudanHttp([string] $name, [string] $url) {
    $end = [DateTime]::UtcNow.AddSeconds(150)
    do {
        if (!(Get-MudanProcess $name)) { throw "$name exited. Check .local logs." }
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 10
            if ($response.StatusCode -eq 200) { Write-Output "Ready $url"; return }
        } catch { Start-Sleep -Seconds 2 }
    } while ([DateTime]::UtcNow -lt $end)
    throw "$name did not become ready. Check .local logs."
}

if ($Action -in 'stop','restart') {
    foreach ($name in 'storefront','worker','server') {
        $p = Get-MudanProcess $name
        if ($p) {
            Stop-Process -InputObject $p
            if (!$p.WaitForExit(15000)) { throw "Unable to stop $name" }
            Write-Output "Stopped MUDAN $name"
        }
    }
    if ($Action -eq 'stop') { return }
}

if ($Action -ne 'check') {
    Start-MudanProcess server $server 'dist\index.js' '' 3000
    Wait-MudanHttp server 'http://127.0.0.1:3000/dashboard/'
    Start-MudanProcess worker $server 'dist\index-worker.js'
    $until = [datetime]::UtcNow.AddSeconds(100)
    do {
        if (!(Get-MudanProcess worker)) { throw 'MUDAN worker stopped during startup' }
        if (Select-String -Quiet -LiteralPath (Join-Path $state 'worker.log') -Pattern 'Vendure Worker is ready|Starting queue|JobQueue started|Starting job queues|Vendure Worker started') { break }
        if ([datetime]::UtcNow -ge $until) { throw 'Check MUDAN worker log before proceeding' }
        Start-Sleep -Seconds 2
    } while ($true)
}
if ($Action -eq 'check') {Wait-MudanHttp server 'http://127.0.0.1:3000/dashboard/'
}
if ($Action -eq 'backend') { return }
if ($Action -ne 'check') {
    $next = 'node_modules\next\dist\bin\next'
    if (!(Test-Path -LiteralPath (Join-Path $shop $next))) { $next = "..\..\$next" }
    Start-MudanProcess storefront $shop $next 'start --hostname 127.0.0.1 --port 3001' 3001
}
Wait-MudanHttp storefront 'http://127.0.0.1:3001/en'
if (!(Get-MudanProcess worker)) { throw 'Worker is not running' }
Write-Output 'Worker process running'
if ($Action -eq 'check') {
    & $node (Join-Path $root 'scripts\shop-smoke.mjs')
    if ($LASTEXITCODE) { throw 'Shop API check failed' }
}
