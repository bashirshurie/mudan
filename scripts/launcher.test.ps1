# Exercise success and a real lock conflict without stopping any service.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$run = Join-Path $root '.local\run'
$log = Join-Path $root ".local\logs\launcher-probe-$PID"

function Test-LauncherExit([string] $Script, [int] $Expected) {
    $process = Start-Process -FilePath powershell.exe -WindowStyle Hidden -PassThru -WorkingDirectory $root `
        -ArgumentList '-NoProfile','-File',$Script,'status' `
        -RedirectStandardOutput "$log.out.log" -RedirectStandardError "$log.err.log"
    try {
        # In Windows PowerShell 5.1 WaitForExit alone can leave ExitCode null.
        $null = $process.Handle
        if (!$process.WaitForExit(30000)) { throw "Timed out checking $Script" }
        $code = $process.ExitCode
        if ($null -eq $code -or $code -ne $Expected) {
            throw "$Script expected $Expected, observed '$code'. See $log.err.log"
        }
        if ($Expected -eq 0 -and !(Select-String -LiteralPath "$log.out.log" -SimpleMatch 'PostgreSQL' -Quiet)) {
            throw 'Missing status output.'
        }
        if ($Expected -eq 1 -and !(Select-String -LiteralPath "$log.err.log" -SimpleMatch 'launcher.lock' -Quiet)) {
            throw 'Expected a launcher lock conflict.'
        }
        Write-Output "$Script status returned $code as expected."
    } finally { $process.Dispose() }
}

foreach ($scriptPath in @('MUDAN.ps1','scripts\apps.ps1')) {
    Test-LauncherExit $scriptPath 0
    $lock = [IO.File]::Open((Join-Path $run 'launcher.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    try { Test-LauncherExit $scriptPath 1 } finally { $lock.Dispose() }
}
