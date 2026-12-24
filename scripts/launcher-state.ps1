# Loaded by MUDAN.ps1 under the launcher lock. Inspection never signals a
# process or edits a record. A missing PID is different from a failed query.
function Get-RuntimeFile([string] $Path) {
    if (!(Test-Path -LiteralPath $Path)) { return }
    $item = Get-Item -Force -LiteralPath $Path
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Unexpected runtime file: $Path"
    }
    return $item
}

function Assert-PortOwner([int] $Port, [int] $Owner = 0, [switch] $Starting) {
    $listeners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object LocalPort -eq $Port)
    foreach ($listener in $listeners) {
        if (!$Owner -or $listener.OwningProcess -ne $Owner -or $listener.LocalAddress -ne '127.0.0.1') {
            throw "Port $Port conflict (PID $($listener.OwningProcess)). Inspect the listener before proceeding."
        }
    }
    if ($Owner -and !$Starting -and !$listeners.Count) { throw "PID $Owner is not listening on 127.0.0.1:$Port." }
}

function Get-RecordProcess([int] $ProcessId, [datetime] $Started, [string] $Executable,
                           [string] $CommandPattern, [int] $ToleranceSeconds = 0) {
    $info = Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction Stop
    if (!$info) { return }
    if ($info.Name -eq [IO.Path]::GetFileName($Executable) -and !$info.ExecutablePath) {
        throw "Cannot verify PID $ProcessId. Run as the Windows owner of this installation."
    }
    # CIM timestamps can lose sub-microsecond precision. Only a demonstrably
    # newer process can be PID reuse. Verify exact Node ticks on the handle below.
    if ($info.CreationDate -and
        $info.CreationDate.ToUniversalTime() -gt $Started.AddSeconds($ToleranceSeconds).AddMilliseconds(1)) {
        return
    }
    $process = Get-Process -Id $ProcessId -ErrorAction Stop
    if (!$process.StartTime -or $process.Path -ne $Executable -or $info.ExecutablePath -ne $Executable -or
        !$info.CommandLine -or $info.CommandLine.Replace('/','\') -notmatch $CommandPattern -or
        [Math]::Abs(($process.StartTime.ToUniversalTime() - $Started).TotalSeconds) -gt $ToleranceSeconds) {
        throw "Cannot verify PID $ProcessId for $Executable. Inspect the process and its runtime record."
    }
    return $process
}

function Get-PostgresStatus {
    & $control -D $data status | Out-Null
    return $LASTEXITCODE
}

function Get-DatabaseProcess {
    $file = Get-RuntimeFile (Join-Path $data 'postmaster.pid')
    $postgres = Join-Path $bin 'postgres.exe'
    if ($file) {
        $meta = @(Get-Content -LiteralPath $file.FullName -TotalCount 4)
        if ($meta.Count -ne 4 -or $meta[0] -notmatch '^[1-9][0-9]{0,9}$' -or
            $meta[2] -notmatch '^[1-9][0-9]{9}$' -or $meta[3] -ne '55434' -or
            ![IO.Path]::IsPathRooted($meta[1]) -or [IO.Path]::GetFullPath($meta[1]) -ne $data) {
            throw 'Invalid postmaster.pid. Inspect the primary cluster path, port and log.'
        }
        $stamp = [DateTimeOffset]::FromUnixTimeSeconds([long]$meta[2]).UtcDateTime
        if ($stamp -gt [DateTime]::UtcNow) { throw 'Future start time in postmaster.pid.' }
        $pattern = '(?:^|\s)"?-D"?\s+"?' + [regex]::Escape($data) + '"?(?:\s|$)'
        $process = Get-RecordProcess $meta[0] $stamp $postgres $pattern 15
        if ($process) {
            Assert-PortOwner 55434 $process.Id
            return $process
        }
    }
    Assert-PortOwner 55434
    $candidates = Get-CimInstance Win32_Process -Filter "Name='postgres.exe' OR Name='pg_ctl.exe'" -ErrorAction Stop
    foreach ($candidate in $candidates) {
        if ($candidate.ExecutablePath -in $postgres,$control -or
            ($candidate.CommandLine -and $candidate.CommandLine.Replace('/','\') -match [regex]::Escape($data))) {
            throw "Unmanaged PostgreSQL process $($candidate.ProcessId). Inspect the primary cluster."
        }
    }
    # Never move, delete or signal a stale postmaster.pid. On Windows pg_ctl
    # checks the PostgreSQL signal pipe. Only PostgreSQL may reclaim its lock.
    if ($file -and (Get-PostgresStatus) -ne 3) {
        throw 'PostgreSQL did not confirm the primary is stopped. Inspect postmaster.pid and primary.log.'
    }
}

function Get-ServiceRecord([string] $Name) {
    $file = Get-RuntimeFile (Join-Path $runDir "$Name.json")
    if (!$file) { return }
    $raw = Get-Content -Raw -LiteralPath $file.FullName
    $record = $raw | ConvertFrom-Json
    if ($raw -notmatch '^\s*\{' -or $record -isnot [pscustomobject] -or $record.key -isnot [string] -or
        $record.key -cnotmatch '\A[a-f0-9]{32}\z' -or $record.root -isnot [string] -or $record.root -ne $root -or
        $record.mode -isnot [string] -or $record.mode -cne 'built' -or
        ($record.id -isnot [int] -and $record.id -isnot [long]) -or $record.id -le 0 -or $record.id -gt [int]::MaxValue -or
        $record.started -isnot [string] -or $record.started -notmatch '\A[1-9][0-9]{17}\z' -or
        [long]$record.started -gt [DateTime]::UtcNow.Ticks) {
        throw "Invalid $Name record. Inspect .local/run/$Name.json."
    }
    $stamp = [datetime]::new([long]$record.started, [DateTimeKind]::Utc)
    # Windows PowerShell 5.1 Start-Process can append a trailing space.
    $pattern = '^"?' + [regex]::Escape($node) + '"?\s+"' + [regex]::Escape($runner) +
        '"\s+' + $Name + '\s+' + $record.key + '\s*\z'
    $process = Get-RecordProcess $record.id $stamp $node $pattern
    return [pscustomobject]@{
        Name=$Name; id=$record.id; key=$record.key; mode=$record.mode
        Process=$process; Path=$file.FullName; Raw=$raw
    }
}

function Get-RecordMarkers($Record) {
    $prefix = Join-Path $runDir $Record.key
    $ready = Get-RuntimeFile "$prefix.ready"
    $stop = Get-RuntimeFile "$prefix.stop"
    if ($ready -and (Get-Content -Raw -LiteralPath $ready.FullName) -cne [string]$Record.id) {
        throw "Unverified $($Record.Name) readiness marker. Inspect .local/run."
    }
    if ($stop -and $stop.Length -ne 0) { throw "Unexpected $($Record.Name) stop marker." }
    if ($ready) { $ready.FullName }
    if ($stop) { $stop.FullName }
}

function Test-Ready($Record) {
    if (!$Record.Process) { return $false }
    $marker = Join-Path $runDir "$($Record.key).ready"
    return (Get-RuntimeFile $marker) -and (Get-Content -Raw -LiteralPath $marker) -ceq [string]$Record.id
}

function Get-ApplicationState {
    $records = @{}
    $managed = @()
    $keys = @()
    foreach ($name in $services) {
        $record = Get-ServiceRecord $name
        if ($record) {
            if ($record.key -in $keys) { throw "Duplicate $name marker key in .local/run." }
            $keys += $record.key
            $records[$name] = $record
            $null = Get-RecordMarkers $record
            if ($record.Process) { $managed += $record.id }
        }
        if ($web[$name]) {
            if (!$record.Process) { Assert-PortOwner $web[$name] }
            else { Assert-PortOwner $web[$name] $record.id -Starting:(!(Test-Ready $record)) }
        }
    }
    foreach ($process in (Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop)) {
        if ($process.ProcessId -notin $managed -and ($process.ExecutablePath -eq $node -or
            ($process.CommandLine -and $process.CommandLine.Replace('/','\') -match [regex]::Escape($runner)))) {
            throw "Unmanaged MUDAN Node process $($process.ProcessId). Check its owner before proceeding."
        }
    }
    return $records
}

function Save-StaleRecords($Records) {
    $archive = Join-Path $runDir ('stale-' + [Guid]::NewGuid().ToString('N'))
    foreach ($record in $Records.Values) {
        if ($record.Process) { continue }
        $current = Get-ServiceRecord $record.Name
        if ($current.Process -or $current.Raw -cne $record.Raw) { throw "Changed $($record.Name) record." }
        if ($web[$record.Name]) { Assert-PortOwner $web[$record.Name] }
        $files = @(Get-RecordMarkers $current) + $current.Path
        if (!(Test-Path -LiteralPath $archive)) { New-Item -ItemType Directory -Path $archive | Out-Null }
        foreach ($file in $files) { [IO.File]::Move($file, (Join-Path $archive ([IO.Path]::GetFileName($file)))) }
        Write-Output "Archived stale $($record.Name) record (old PID $($record.id)) in $archive"
    }
}
