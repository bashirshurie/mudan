# Compatibility entry point. The project launcher owns both the apps and PostgreSQL.
param(
    [Parameter(Mandatory)][ValidateSet('start','stop','restart','check','backend')]
    [string] $Action
)

$launcher = Join-Path (Split-Path -Parent $PSScriptRoot) 'MUDAN.ps1'
if ($Action -eq 'backend') {
    & $launcher start -BackendOnly
} else {
    & $launcher $Action
}
