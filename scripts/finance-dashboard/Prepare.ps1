$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
Set-Location $root
$folder = Join-Path $root '.artifacts/finance-dashboard-acceptance'
if (Test-Path (Join-Path $folder 'credentials.xml')) { throw 'Existing acceptance credentials found. Do not reseed; inspect the retained manifest.' }
git check-ignore -q .artifacts/finance-dashboard-acceptance/credentials.xml
if ($LASTEXITCODE -ne 0) { throw 'Acceptance artifacts must be ignored before generating credentials.' }
New-Item -ItemType Directory -Force $folder | Out-Null
$tag = [Guid]::NewGuid().ToString('N')
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $credentials = @{}
    foreach ($alias in @('owner','member','outsider')) {
        $bytes = New-Object byte[] 32; $rng.GetBytes($bytes)
        $password = ConvertTo-SecureString ('Test!Aa1' + [Convert]::ToBase64String($bytes)) -AsPlainText -Force
        $credentials[$alias] = New-Object Management.Automation.PSCredential("finance-test-$tag-$alias@integration.evora.test", $password)
    }
    $credentials | Export-Clixml (Join-Path $folder 'credentials.xml')
} finally { $rng.Dispose() }
# DPAPI protects the local credential file for this Windows identity. No secret stdout/arguments.
& docker cp (Join-Path $PSScriptRoot 'Fingerprints.sql') evora-dev-sqlserver-1:/tmp/finance-dashboard-before.sql
if ($LASTEXITCODE -ne 0) { throw 'EVORA SQL baseline could not be prepared.' }
& docker exec evora-dev-sqlserver-1 sh /tmp/evora-phase6b-sql.sh -d Evora -i /tmp/finance-dashboard-before.sql > (Join-Path $folder 'before.log')
if ($LASTEXITCODE -ne 0) { throw 'EVORA SQL baseline failed.' }
$inputData = @{ tag = $tag; accounts = @{} }
foreach ($alias in @('owner','member','outsider')) {
    $inputData.accounts[$alias] = @{ email = $credentials[$alias].UserName; password = $credentials[$alias].GetNetworkCredential().Password }
}
$inputData | ConvertTo-Json -Depth 4 -Compress | & node (Join-Path $PSScriptRoot 'Seed.cjs')
$seedExit = $LASTEXITCODE
$inputData = $null; $credentials = $null
if ($seedExit -ne 0) { throw 'Seeding/acceptance failed. Partial owned records were retained; do not rerun blindly.' }
& docker cp (Join-Path $folder 'preservation.sql') evora-dev-sqlserver-1:/tmp/finance-dashboard-after.sql
if ($LASTEXITCODE -ne 0) { throw 'Preservation query transfer failed.' }
& docker exec evora-dev-sqlserver-1 sh /tmp/evora-phase6b-sql.sh -d Evora -i /tmp/finance-dashboard-after.sql > (Join-Path $folder 'after.log')
if ($LASTEXITCODE -ne 0) { throw 'Preservation query failed.' }
$preserved = [IO.File]::ReadAllText((Join-Path $folder 'before.log')) -eq [IO.File]::ReadAllText((Join-Path $folder 'after.log'))
@{ ExistingRecordsPreserved = $preserved; DataRetainedForAndroid = $true } | ConvertTo-Json | Set-Content (Join-Path $folder 'preservation-result.json')
if (-not $preserved) { throw 'Baseline digest mismatch; investigate concurrent changes. No cleanup attempted.' }
Write-Output 'PASS: API acceptance and baseline preservation. TEST records retained; credentials never printed.'
