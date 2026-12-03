$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
. (Join-Path $PSScriptRoot 'Set-DevelopmentEnvironment.ps1')
$localDotnet=Join-Path $root '.tools/dotnet/dotnet.exe'
$dotnet=if(Test-Path -LiteralPath $localDotnet){$localDotnet}else{(Get-Command dotnet -ErrorAction Stop).Source}
& $dotnet test --solution (Join-Path $root 'backend/Evora.slnx') -c Release
exit $LASTEXITCODE
