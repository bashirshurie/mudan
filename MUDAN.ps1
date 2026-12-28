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
$web = @{server=3000; storefront=3001}
. (Join-Path $root 'scripts\launcher-state.ps1')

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

function Test-Database {
    if (!(Get-DatabaseProcess)) { return $false }
    & (Join-Path $bin 'pg_isready.exe') -q -h 127.0.0.1 -p 55434 -U mudan_app -d mudan
    return $LASTEXITCODE -eq 0
}

function Start-Database {
    if (!(Get-DatabaseProcess)) {
        if (Test-Path -LiteralPath (Join-Path $data 'postmaster.pid')) {
            Write-Output 'Verified stale postmaster.pid. PostgreSQL will perform native recovery.'
        }
        & $control -D $data -l (Join-Path $logs 'primary.log') -w -t 90 start
        if ($LASTEXITCODE) { throw 'PostgreSQL startup failed. Check .local/logs/primary.log.' }
    }
    if (!(Test-Database)) { throw 'PostgreSQL is unavailable.' }
}

function Start-Component([string] $Name, [string] $Url = '') {
    $record = Get-ServiceRecord $Name
    if (!$record) {
        if ($web[$Name]) { Assert-PortOwner $web[$Name] }
        $key = [Guid]::NewGuid().ToString('N')
        $process = Start-Process -FilePath $node -WorkingDirectory $root -WindowStyle Hidden -PassThru `
            -ArgumentList ('"{0}" {1} {2}' -f $runner,$Name,$key) `
            -RedirectStandardOutput (Join-Path $logs "$Name.log") -RedirectStandardError (Join-Path $logs "$Name.err.log")
        $record = @{id=$process.Id; started=$process.StartTime.ToUniversalTime().Ticks.ToString()
                    key=$key; mode='built'; root=$root}
        $temp = Join-Path $runDir "$key.tmp"
        $record | ConvertTo-Json | Set-Content -LiteralPath $temp -Encoding UTF8
        [IO.File]::Move($temp, (Join-Path $runDir "$Name.json"))
    }
    Wait-Component $Name $Url
}

function Wait-Component([string] $Name, [string] $Url = '') {
    # A cold Vendure start can exceed four minutes on the classroom machine.
    # Keep checking the same managed process and fail immediately if it exits.
    $until = [DateTime]::UtcNow.AddMinutes(10)
    do {
        $record = Get-ServiceRecord $Name
        if (!$record.Process) { throw "$Name is stopped. Check .local/logs/$Name.err.log." }
        if (Test-Ready $record) {
            if (!$Url) { Write-Output "$Name ready"; return }
            Assert-PortOwner $web[$Name] $record.id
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

function Stop-Component([string] $Name, $Expected) {
    $record = Get-ServiceRecord $Name
    if (!$record.Process -or $record.Raw -cne $Expected.Raw) { throw "Changed $Name identity before shutdown." }
    $marker = Join-Path $runDir $record.key
    # Open the handle while the service is still running, before it receives the stop signal.
    $null = $record.Process.Handle
    if (!(Get-RuntimeFile "$marker.stop")) { New-Item -ItemType File -Path "$marker.stop" | Out-Null }
    if (!$record.Process.WaitForExit(90000)) { throw "$Name is still draining. PostgreSQL left running." }
    if (Test-Path -LiteralPath "$marker.ready") { throw "$Name did not clear readiness. Inspect its log." }
    $code = $record.Process.ExitCode
    if ((Get-Content -Raw -LiteralPath $record.Path) -cne $record.Raw) { throw "Changed $Name record during shutdown." }
    Remove-Item -LiteralPath "$marker.stop",$record.Path
    # The installed Next.js SIGTERM handler exits 143 after draining the storefront.
    if ($code -ne 0 -and !($Name -eq 'storefront' -and $code -eq 143)) {
        throw "$Name exited unexpectedly during shutdown (exit $code). Check .local/logs."
    }
    Write-Output "Stopped $Name (exit $code)"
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
    # Complete all identity and conflict checks before archiving or draining anything.
    $db = Get-DatabaseProcess
    $records = Get-ApplicationState
    if ($Action -eq 'status') {
        if ($db) { Write-Output "PostgreSQL 55434 PID $($db.Id) ready=$(Test-Database)" }
        elseif (Test-Path -LiteralPath (Join-Path $data 'postmaster.pid')) {
            Write-Output 'PostgreSQL stopped (stale postmaster.pid, native recovery on start)'
        }
        else { Write-Output 'PostgreSQL stopped' }
        foreach ($name in $services) {
            $record = $records[$name]
            if ($record.Process) { Write-Output "$name $($record.mode) PID $($record.id) ready=$(Test-Ready $record)" }
            elseif ($record) { Write-Output "$name stopped (stale PID $($record.id))" }
            else { Write-Output "$name stopped" }
        }
        if (Test-Ready $records.server) { Write-Output 'Dashboard served by Vendure on 3000' }
        return
    }
    $dashboard = 'http://localhost:3000/dashboard/'
    $shop = 'http://localhost:3001'
    if ($Action -eq 'check') {
        if (!(Test-Database)) { throw 'Local PostgreSQL is stopped.' }
        & $node $runner check
        if ($LASTEXITCODE) { throw 'Local configuration or database check failed.' }
        Wait-Component server $dashboard
        Wait-Component worker
        Wait-Component storefront "$shop/en"
        Wait-Component storefront "$shop/so"
        Wait-Component server 'http://127.0.0.1:3000/dashboard/'
        Wait-Component storefront 'http://127.0.0.1:3001/en'
        Wait-Component storefront 'http://127.0.0.1:3001/so'
        & $node (Join-Path $root 'scripts\shop-smoke.mjs')
        if ($LASTEXITCODE) { throw 'Shop API check failed.' }
        return
    }
    if ($Action -eq 'build' -and ($records.Values | Where-Object Process)) { throw 'Stop the stack before rebuilding.' }
    if ($Action -ne 'stop') { Assert-Settings }
    Save-StaleRecords $records
    if ($Action -in 'stop','restart') {
        foreach ($name in $services) {
            if ($records[$name].Process) { Stop-Component $name $records[$name] }
        }
        if ($db) {
            $current = Get-DatabaseProcess
            if (!$current -or $current.Id -ne $db.Id -or $current.StartTime -ne $db.StartTime) {
                throw 'PostgreSQL identity changed during shutdown.'
            }
            # Retain the verified Windows process while pg_ctl reads the PID file.
            $null = $current.Handle
            $file = Get-RuntimeFile (Join-Path $data 'postmaster.pid')
            if ($current.HasExited -or !$file -or (Get-Content -LiteralPath $file.FullName -TotalCount 1) -ne [string]$current.Id) {
                throw 'PostgreSQL PID changed during shutdown.'
            }
            & $control -D $data -m fast -w -t 90 stop
            if ($LASTEXITCODE) { throw 'PostgreSQL did not shut down cleanly.' }
        }
        if ($Action -eq 'stop') { return }
        if ((Get-ApplicationState).Count) { throw 'Unexpected application records after shutdown.' }
    }
    if ($Action -eq 'build') { Invoke-Build server }
    Start-Database
    Start-Component server $dashboard
    Start-Component worker
    if ($Action -eq 'build') { Invoke-Build storefront }
    Start-Component storefront "$shop/en"
}

function Assert-Settings {
    foreach ($key in @('DB_CLUSTER_ID','DB_HOST','DB_PORT','DB_NAME','DB_SCHEMA','DB_USERNAME','DB_PASSWORD',
        'COOKIE_SECRET','SUPERADMIN_USERNAME','SUPERADMIN_PASSWORD','VENDURE_SERVER_PORT','CORS_ORIGINS',
        'VENDURE_SHOP_API_URL','VENDURE_CHANNEL_TOKEN','NEXT_PUBLIC_SITE_URL','REVALIDATION_SECRET','MUDAN_LAB')) {
        if (Test-Path -LiteralPath "Env:\$key") { throw "Remove the inherited $key override or use a fresh shell." }
    }
    $env:VENDURE_DISABLE_TELEMETRY = 'true'
    $env:NEXT_TELEMETRY_DISABLED = '1'
    & $node $runner settings
    if ($LASTEXITCODE) { throw 'Local configuration check failed.' }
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
