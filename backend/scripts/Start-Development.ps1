param([switch]$InitializeAuthKeys)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
. (Join-Path $PSScriptRoot 'Assert-DevelopmentApiStopped.ps1')
. (Join-Path $PSScriptRoot 'Set-DevelopmentEnvironment.ps1') -InitializeAuthKeys:$InitializeAuthKeys
$localDotnet=Join-Path $root '.tools/dotnet/dotnet.exe'
$dotnet=if(Test-Path -LiteralPath $localDotnet){$localDotnet}else{(Get-Command dotnet -ErrorAction Stop).Source}
& $dotnet run --project (Join-Path $root 'backend/src/Evora.API')
exit $LASTEXITCODE
