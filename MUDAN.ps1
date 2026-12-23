[CmdletBinding()]
param(
    [Parameter(Mandatory, Position=0)]
    [ValidateSet('start','stop','restart','status','check','build')]
    [string] $Action
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$local = Join-Path $root '.local'
$runDir = Join-Path $local 'run'
$logs = Join-Path $local 'logs'
$data = Join-Path $local 'private\primary'
$bin = Join-Path $local 'pgsql\bin'
$control = Join-Path $bin 'pg_ctl.exe'
$node = Join-Path $local 'node\node.exe'
$runner = Join-Path $root 'scripts\local-service.cjs'
$services = @('storefront','worker','server')

function Test-Port([int] $Port) {
    return [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $Port
}

function Assert-Cluster {
    $settings = Get-Content -LiteralPath (Join-Path $root 'apps\server\.env')
    $pin = @($settings | Where-Object { $_ -match '^DB_CLUSTER_ID=' })
    if ($pin.Count -ne 1 -or $pin[0] -notmatch '^DB_CLUSTER_ID="?([0-9]{1,20})"?$') {
        throw 'Set the verified DB_CLUSTER_ID in apps/server/.env.'
    }
    $expected = $Matches[1]
    $info = & (Join-Path $bin 'pg_controldata.exe') $data
    $identifiers = @($info -cmatch '^Database system identifier:\s+[0-9]+\s*$')
    if ($LASTEXITCODE -or $identifiers.Count -ne 1 -or
        $identifiers[0] -cnotmatch "^Database system identifier:\s+$expected\s*$") {
        throw 'Unexpected local PostgreSQL cluster.'
    }
}

function Get-DatabaseProcess {
    $file = Join-Path $data 'postmaster.pid'
    if (!(Test-Path -LiteralPath $file)) { return }
    $meta = Get-Content -LiteralPath $file -TotalCount 4
    if ($meta.Count -ne 4 -or $meta[0] -notmatch '^\d+$' -or $meta[2] -notmatch '^\d+$') {
        throw 'Invalid postmaster.pid. Inspect the primary cluster and log.'
    }
    $process = Get-Process -Id ([int]$meta[0]) -ErrorAction SilentlyContinue
    if (!$process -or $process.Path -ne (Join-Path $bin 'postgres.exe') -or
        [IO.Path]::GetFullPath($meta[1]) -ne $data -or $meta[3] -ne '55434' -or
        [Math]::Abs(([DateTimeOffset]$process.StartTime).ToUnixTimeSeconds() - [long]$meta[2]) -gt 15) {
        throw 'PostgreSQL PID, executable or data directory mismatch. Inspect postmaster.pid and the log.'
    }
    return $process
}

function Test-Database {
    if (!(Get-DatabaseProcess)) { return $false }
    & (Join-Path $bin 'pg_isready.exe') -q -h 127.0.0.1 -p 55434 -U mudan_app -d mudan
    return $LASTEXITCODE -eq 0
}

function Start-Database {
    if (!(Get-DatabaseProcess)) {
        if (Test-Port 55434) { throw 'Port 55434 is in use by another service.' }
        & $control -D $data -l (Join-Path $logs 'primary.log') -w -t 90 start
        if ($LASTEXITCODE) { throw 'PostgreSQL startup failed. Check .local/logs/primary.log.' }
    }
    if (!(Test-Database)) { throw 'PostgreSQL is unavailable.' }
}

function Get-ServiceRecord([string] $Name) {
    $path = Join-Path $runDir "$Name.json"
    if (!(Test-Path -LiteralPath $path)) { return }
    $record = Get-Content -Raw -LiteralPath $path | ConvertFrom-Json
    if ($record.key -notmatch '^[a-f0-9]{32}$') { throw "Invalid $Name state." }
    $process = Get-Process -Id $record.id -ErrorAction SilentlyContinue
    if (!$process) { return }
    if ($process.Path -ne $node -or $process.StartTime.ToUniversalTime().Ticks.ToString() -ne $record.started -or
        $record.root -ne $root -or $record.mode -ne 'built') {
        throw "Unexpected $Name process. Inspect .local/run and the process owner."
    }
    # Keep this verified process handle through shutdown. Windows may release Path before the PID disappears.
    $record | Add-Member -NotePropertyName Process -NotePropertyValue $process
    return $record
}

function Test-Ready($Record) {
    if (!$Record) { return $false }
    $marker = Join-Path $runDir "$($Record.key).ready"
    return (Get-Content -LiteralPath $marker -ErrorAction SilentlyContinue) -eq [string]$Record.id
}

function Start-Component([string] $Name, [string] $Url = '') {
    $record = Get-ServiceRecord $Name
    if (!$record) {
        $key = [Guid]::NewGuid().ToString('N')
        $process = Start-Process -FilePath $node -WorkingDirectory $root -WindowStyle Hidden -PassThru `
            -ArgumentList ('"{0}" {1} {2}' -f $runner,$Name,$key) `
            -RedirectStandardOutput (Join-Path $logs "$Name.log") -RedirectStandardError (Join-Path $logs "$Name.err.log")
        $record = @{id=$process.Id; started=$process.StartTime.ToUniversalTime().Ticks.ToString()
                    key=$key; mode='built'; root=$root}
        $record | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $runDir "$Name.json") -Encoding UTF8
    }
    Wait-Component $Name $Url
}

function Wait-Component([string] $Name, [string] $Url = '') {
    $until = [DateTime]::UtcNow.AddSeconds(240)
    do {
        $record = Get-ServiceRecord $Name
        if (!$record) { throw "$Name is stopped. Check .local/logs/$Name.err.log." }
        if (Test-Ready $record) {
            if (!$Url) { Write-Output "$Name ready"; return }
            try {
                $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 30
                if ($response.StatusCode -eq 200) { Write-Output "$Name ready at $Url"; return }
            } catch {
                if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -ge 500) {
                    throw "$Name returned HTTP $([int]$_.Exception.Response.StatusCode). Check .local/logs."
                }
            }
        }
        Start-Sleep -Seconds 1
    } while ([DateTime]::UtcNow -lt $until)
    throw "Timeout waiting for $Name. Check .local/logs."
}

function Stop-Component([string] $Name) {
    $record = Get-ServiceRecord $Name
    if (!$record) { return }
    $marker = Join-Path $runDir $record.key
    # Open the handle while the service is still running, before it receives the stop signal.
    $null = $record.Process.Handle
    New-Item -ItemType File -Path "$marker.stop" -Force | Out-Null
    if (!$record.Process.WaitForExit(90000)) { throw "$Name is still draining. PostgreSQL left running." }
    if (Test-Path -LiteralPath "$marker.ready") { throw "$Name did not clear readiness. Inspect its log." }
    $code = $record.Process.ExitCode
    Remove-Item -LiteralPath "$marker.stop",(Join-Path $runDir "$Name.json")
    # The installed Next.js SIGTERM handler exits 143 after draining the storefront.
    if ($code -ne 0 -and !($Name -eq 'storefront' -and $code -eq 143)) {
        throw "$Name exited unexpectedly during shutdown (exit $code). Check .local/logs."
    }
    Write-Output "Stopped $Name (exit $code)"
}

function Assert-FreePorts {
    $web = @{server=3000; storefront=3001}
    $managed = @()
    foreach ($name in $services) {
        $record = Get-ServiceRecord $name
        if ($record) {
            if ($Action -eq 'build') { throw 'Stop the stack before rebuilding.' }
            $managed += $record.id
        } elseif (Test-Path -LiteralPath (Join-Path $runDir "$name.json")) {
            throw "Unverified $name record in .local/run. Inspect before starting."
        }
        if (!$record -and $web[$name] -and (Test-Port $web[$name])) {
            throw "Port $($web[$name]) is occupied. No unrelated process was stopped."
        }
    }
    foreach ($process in (Get-Process -Name node -ErrorAction SilentlyContinue)) {
        if ($process.Path -eq $node -and $process.Id -notin $managed) {
            throw "Unmanaged MUDAN Node process $($process.Id). Check its owner before starting."
        }
    }
}

function Invoke-Build([string] $Workspace) {
    Push-Location -LiteralPath $root
    try {
        & npm.cmd run build -w $Workspace
        if ($LASTEXITCODE) { throw "$Workspace build failed. Inspect the build output." }
    } finally { Pop-Location }
}

function Invoke-Launcher {
    Assert-Cluster
    $server = Get-ServiceRecord 'server'
    if ($Action -eq 'status') {
        $db = Get-DatabaseProcess
        if ($db) { Write-Output "PostgreSQL 55434 PID $($db.Id) ready=$(Test-Database)" }
        elseif (Test-Port 55434) { Write-Output 'PostgreSQL port conflict on 55434' }
        else { Write-Output 'PostgreSQL stopped' }
        foreach ($name in $services) {
            $record = Get-ServiceRecord $name
            if ($record) { Write-Output "$name $($record.mode) PID $($record.id) ready=$(Test-Ready $record)" }
            else { Write-Output "$name stopped" }
        }
        if ($server) { Write-Output 'Dashboard served by Vendure on 3000' }
        return
    }
    if ($Action -in 'stop','restart') {
        foreach ($name in $services) { Stop-Component $name }
        if (Get-DatabaseProcess) {
            & $control -D $data -m fast -w -t 90 stop
            if ($LASTEXITCODE) { throw 'PostgreSQL did not shut down cleanly.' }
        }
        if ($Action -eq 'stop') { return }
    }
    $dashboard = 'http://127.0.0.1:3000/dashboard/'
    $shop = 'http://127.0.0.1:3001'
    if ($Action -eq 'check') {
        if (!(Test-Database)) { throw 'Local PostgreSQL is stopped.' }
        & $node $runner check
        if ($LASTEXITCODE) { throw 'Local configuration or database check failed.' }
        Wait-Component server $dashboard
        Wait-Component worker
        Wait-Component storefront "$shop/en"
        Wait-Component storefront "$shop/so"
        & $node (Join-Path $root 'scripts\shop-smoke.mjs')
        if ($LASTEXITCODE) { throw 'Shop API check failed.' }
        return
    }
    Assert-FreePorts
    foreach ($key in @('DB_CLUSTER_ID','DB_HOST','DB_PORT','DB_NAME','DB_SCHEMA','DB_USERNAME','DB_PASSWORD',
        'COOKIE_SECRET','SUPERADMIN_USERNAME','SUPERADMIN_PASSWORD','VENDURE_SERVER_PORT','CORS_ORIGINS',
        'VENDURE_SHOP_API_URL','VENDURE_CHANNEL_TOKEN','NEXT_PUBLIC_SITE_URL','REVALIDATION_SECRET','MUDAN_LAB')) {
        if (Test-Path -LiteralPath "Env:\$key") { throw "Remove the inherited $key override or use a fresh shell." }
    }
    $env:VENDURE_DISABLE_TELEMETRY = 'true'
    $env:NEXT_TELEMETRY_DISABLED = '1'
    & $node $runner settings
    if ($LASTEXITCODE) { throw 'Local configuration check failed.' }
    if ($Action -eq 'build') { Invoke-Build server }
    Start-Database
    Start-Component server $dashboard
    Start-Component worker
    if ($Action -eq 'build') { Invoke-Build storefront }
    Start-Component storefront "$shop/en"
}

try {
    if (!(Test-Path -LiteralPath $node -PathType Leaf)) { throw 'Missing .local/node/node.exe. See docs/local-development.md.' }
    foreach ($dir in @($local,(Join-Path $local 'node'),$runDir,$logs,(Join-Path $local 'private'),$data,(Join-Path $local 'pgsql'),$bin)) {
        if (!(Test-Path -LiteralPath $dir -PathType Container)) { throw 'Local runtime missing. See docs/local-development.md.' }
        if ((Get-Item -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked runtime directory: $dir" }
    }
    $lock = [IO.File]::Open((Join-Path $runDir 'launcher.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    try { Invoke-Launcher } finally { $lock.Dispose() }
} catch {
    Write-Error -ErrorRecord $_ -ErrorAction Continue
    exit 1
}
# Return the action result explicitly, independent of the last native helper.
exit 0
