# Legacy commands delegate to the only launcher.
param(
    [Parameter(Mandatory)][ValidateSet('start','stop','restart','status','check')]
    [string] $Action
)

& (Join-Path (Split-Path -Parent $PSScriptRoot) 'MUDAN.ps1') $Action
exit $LASTEXITCODE
