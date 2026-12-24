# Windows PowerShell 5.1. Only temporary text files and simulated process,
# listener and pg_ctl observations. No launcher actions or database access.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'launcher-state.ps1')
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$root = Join-Path $tempRoot ('mudan-state-' + [Guid]::NewGuid().ToString('N'))
$runDir = Join-Path $root 'run'
$data = Join-Path $root 'primary'
$bin = Join-Path $root 'bin'
$control = Join-Path $bin 'pg_ctl.exe'
$node = Join-Path $root 'node.exe'
$runner = Join-Path $root 'local-service.cjs'
$web = @{server=3000; storefront=3001}
$services = @('storefront','worker','server')
$processes = @()
$listeners = @()
$statusCode = 3
$checks = 0

function Get-CimInstance($ClassName, $Filter, $ErrorAction) {
    if ($Filter -match '^ProcessId = (\d+)$') { return $processes | Where-Object ProcessId -eq ([int]$Matches[1]) }
    if ($Filter -eq "Name='node.exe'") { return $processes | Where-Object Name -eq 'node.exe' }
    if ($Filter -like "*postgres.exe*") { return $processes | Where-Object Name -eq 'postgres.exe' }
    throw "Unexpected query $Filter"
}
function Get-Process($Id, $ErrorAction) { return $processes | Where-Object ProcessId -eq $Id }
function Get-NetTCPConnection($State, $ErrorAction) { return $listeners }
function Get-PostgresStatus { return $statusCode }
function New-Observation($Number, $Path, $Time, $Command) {
    [pscustomobject]@{
        Name=[IO.Path]::GetFileName($Path); ExecutablePath=$Path; Path=$Path; CommandLine=$Command
        ProcessId=$Number; Id=$Number; CreationDate=$Time; StartTime=$Time
    }
}
function Assert-State($Condition, $Description) {
    if (!$Condition) { throw "Failed: $Description" }
    $script:checks++
}
function Assert-Rejected([scriptblock] $Probe, $Pattern) {
    try { $null = & $Probe } catch {
        if ($_.Exception.Message -notmatch $Pattern) { throw }
        $script:checks++
        return
    }
    throw "Expected refusal: $Pattern"
}

New-Item -ItemType Directory -Path $root | Out-Null
try {
    New-Item -ItemType Directory -Path $runDir,$data | Out-Null
    $old = [datetime]::UtcNow.AddHours(-2)
    $newer = $old.AddHours(1)
    $key = [Guid]::NewGuid().ToString('N')
    $json = Join-Path $runDir 'storefront.json'
    $ready = Join-Path $runDir "$key.ready"
    $stop = Join-Path $runDir "$key.stop"
    $record = @{id=1234; key=$key; root=$root; mode='built'; started=$old.Ticks.ToString()}
    $record | ConvertTo-Json | Set-Content -LiteralPath $json
    [IO.File]::WriteAllText($ready,'1234')
    $state = Get-ApplicationState
    Assert-State ($state.storefront -and !$state.storefront.Process -and (Test-Path $ready)) 'dead PID is stale, inspection is read-only'
    $processes = @(New-Observation 1234 'C:\Other.exe' $old 'other')
    Assert-Rejected { Get-ApplicationState } 'Cannot verify PID'
    $processes = @(New-Observation 1234 $node $newer $null)
    $processes[0].ExecutablePath = $null
    Assert-Rejected { Get-ApplicationState } 'Cannot verify PID'
    $processes = @(New-Observation 1234 $node $old ('"{0}" "{1}" worker {2}' -f $node,$runner,$key))
    Assert-Rejected { Get-ApplicationState } 'Cannot verify PID'
    $processes[0].CommandLine = '"{0}" "{1}" storefront {2} ' -f $node,$runner,$key
    $processes[0].StartTime = $old.AddTicks(1)
    Assert-Rejected { Get-ApplicationState } 'Cannot verify PID'
    $processes[0].StartTime = $old
    $listeners = @([pscustomobject]@{LocalPort=3001; LocalAddress='127.0.0.1'; OwningProcess=1234})
    $state = Get-ApplicationState
    Save-StaleRecords $state
    Assert-State ((Test-Ready $state.storefront) -and (Test-Path $json)) 'active record and readiness preserved'
    $listeners[0].OwningProcess = 4321
    Assert-Rejected { Get-ApplicationState } 'Port 3001 conflict'
    Remove-Item -LiteralPath $ready
    Assert-Rejected { Get-ApplicationState } 'Port 3001 conflict'
    $listeners = @()
    Assert-State ((Get-ApplicationState).storefront.Process.Id -eq 1234) 'starting service without a marker is preserved'
    $listeners = @([pscustomobject]@{LocalPort=3001; LocalAddress='127.0.0.1'; OwningProcess=4321})
    $processes = @(New-Observation 1234 'C:\Other.exe' $newer 'unrelated')
    Assert-Rejected { Get-ApplicationState } 'Port 3001 conflict'
    $listeners = @()
    $processes += New-Observation 5555 $node $newer 'unmanaged'
    Assert-Rejected { Get-ApplicationState } 'Unmanaged MUDAN Node'
    $processes = @($processes[0])
    [IO.File]::WriteAllText($ready,'5555')
    Assert-Rejected { Get-ApplicationState } 'readiness marker'
    [IO.File]::WriteAllText($ready,'1234')
    $worker = Join-Path $runDir 'worker.json'
    Copy-Item -LiteralPath $json -Destination $worker
    Assert-Rejected { Get-ApplicationState } 'Duplicate'
    Remove-Item -LiteralPath $worker
    $state = Get-ApplicationState
    $record.key = '..\invalid'
    $record | ConvertTo-Json | Set-Content -LiteralPath $json
    Assert-Rejected { Get-ApplicationState } 'Invalid storefront'
    $record.key = $key
    $record.root = 'C:\Other'
    $record | ConvertTo-Json | Set-Content -LiteralPath $json
    Assert-Rejected { Get-ApplicationState } 'Invalid storefront'
    $record.root = $root
    $record.id = 5678
    $record | ConvertTo-Json | Set-Content -LiteralPath $json
    Assert-Rejected { Save-StaleRecords $state } 'Changed storefront'
    $record.id = 1234
    $record | ConvertTo-Json | Set-Content -LiteralPath $json
    [IO.File]::WriteAllText($stop,'')
    $orphan = Join-Path $runDir 'other.ready'
    [IO.File]::WriteAllText($orphan,'5678')
    $null = Save-StaleRecords (Get-ApplicationState)
    $archive = Get-ChildItem -LiteralPath $runDir -Directory
    Assert-State (!(Test-Path $json) -and (Test-Path $orphan) -and
        @(Get-ChildItem -LiteralPath $archive.FullName -File).Count -eq 3) 'reused PID archives only owned files'
    Assert-State ((Get-ApplicationState).Count -eq 0) 'recovery is idempotent'

    $file = Join-Path $data 'postmaster.pid'
    $stamp = ([datetimeoffset]$old).ToUnixTimeSeconds()
    $lines = @('1234',$data,$stamp,'55434')
    Set-Content -LiteralPath $file -Value $lines
    $original = [IO.File]::ReadAllText($file)
    Assert-State (!(Get-DatabaseProcess)) 'reused unrelated PID permits native recovery'
    $processes = @()
    Assert-State (!(Get-DatabaseProcess)) 'absent PID permits native recovery'
    $statusCode = 0
    Assert-Rejected { Get-DatabaseProcess } 'did not confirm'
    $statusCode = 4
    Assert-Rejected { Get-DatabaseProcess } 'did not confirm'
    $statusCode = 3
    $listeners = @([pscustomobject]@{LocalPort=55434; LocalAddress='127.0.0.1'; OwningProcess=5678})
    Assert-Rejected { Get-DatabaseProcess } 'Port 55434 conflict'
    $listeners = @()
    $postgres = Join-Path $bin 'postgres.exe'
    $processes = @(New-Observation 1234 $postgres $newer 'other')
    Assert-Rejected { Get-DatabaseProcess } 'Unmanaged PostgreSQL'
    $processes[0].ExecutablePath = $null
    Assert-Rejected { Get-DatabaseProcess } 'Cannot verify PID'
    $processes = @(New-Observation 1234 $postgres $old 'postgres -D C:\Other')
    Assert-Rejected { Get-DatabaseProcess } 'Cannot verify PID'
    $processes[0].CommandLine = '"{0}" "-D" "{1}"' -f $postgres,$data
    $listeners = @([pscustomobject]@{LocalPort=55434; LocalAddress='127.0.0.1'; OwningProcess=1234})
    Assert-State ((Get-DatabaseProcess).Id -eq 1234) 'running primary verified'
    $listeners[0].OwningProcess = 5678
    Assert-Rejected { Get-DatabaseProcess } 'Port 55434 conflict'
    Assert-State ([IO.File]::ReadAllText($file) -ceq $original) 'native lock never edited'
    $processes = @()
    $listeners = @()
    Set-Content -LiteralPath $file -Value @('1234',$data,$stamp,'5432')
    Assert-Rejected { Get-DatabaseProcess } 'Invalid postmaster'
    Set-Content -LiteralPath $file -Value @('1234','C:\Other',$stamp,'55434')
    Assert-Rejected { Get-DatabaseProcess } 'Invalid postmaster'
    Set-Content -LiteralPath $file -Value 'invalid'
    Assert-Rejected { Get-DatabaseProcess } 'Invalid postmaster'
    Write-Output "$checks launcher recovery checks passed."
} finally {
    $resolved = (Resolve-Path -LiteralPath $root).Path
    if ($resolved -ne $root -or [IO.Path]::GetDirectoryName($resolved) -ne $tempRoot.TrimEnd('\') -or
        [IO.Path]::GetFileName($resolved) -notmatch '^mudan-state-[a-f0-9]{32}$') { throw 'Unexpected test path.' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
