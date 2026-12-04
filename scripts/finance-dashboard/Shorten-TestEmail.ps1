$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
Set-Location $root
$folder=Join-Path $root '.artifacts/finance-dashboard-acceptance'
$manifest=Get-Content (Join-Path $folder 'owned.json') -Raw | ConvertFrom-Json
$credentials=Import-Clixml (Join-Path $folder 'credentials.xml')
$owner=@($manifest.users | Where-Object {$_.alias -eq 'owner'})
$old="finance-test-$($manifest.tag)-owner@integration.evora.test"
$new='test@evora.test'
if($owner.Count -ne 1 -or $owner[0].id -notmatch '^[a-fA-F0-9-]{36}$' -or $manifest.tag -notmatch '^[a-f0-9]{32}$' -or $credentials['owner'].UserName -ne $old){throw 'Owned TEST identity mismatch; no change attempted'}
$credentials['owner']=New-Object Management.Automation.PSCredential($new,$credentials['owner'].Password)
$pending=Join-Path $folder 'credentials.email-pending.xml'
if(Test-Path $pending){throw 'Pending credential recovery exists'}
$credentials | Export-Clixml $pending
$sql=@"
SET NOCOUNT ON; SET XACT_ABORT ON;
IF DB_NAME()<>N'Evora' THROW 51000,'Wrong SQL target',1;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;
IF EXISTS(SELECT 1 FROM Users WITH (UPDLOCK,HOLDLOCK) WHERE NormalizedEmail=N'TEST@EVORA.TEST') THROW 51000,'Short email already in use; no account changed',1;
IF NOT EXISTS(SELECT 1 FROM Users WITH (UPDLOCK,HOLDLOCK) WHERE Id='$($owner[0].id)' AND Email=N'$old' AND DisplayName=N'TEST Finance Dashboard owner') THROW 51000,'Exact TEST owner mismatch',1;
UPDATE Users SET Email=N'$new',NormalizedEmail=N'TEST@EVORA.TEST' WHERE Id='$($owner[0].id)' AND Email=N'$old';
IF @@ROWCOUNT<>1 THROW 51000,'Expected exactly one TEST owner update',1;
COMMIT; PRINT 'PASS: only exact TEST owner email updated; password and finance unchanged';
"@
$sql | Set-Content (Join-Path $folder 'rename-email.sql')
& docker cp (Join-Path $folder 'rename-email.sql') evora-dev-sqlserver-1:/tmp/finance-dashboard-rename-email.sql
if($LASTEXITCODE -ne 0){throw 'SQL transfer failed; no update attempted'}
& docker exec evora-dev-sqlserver-1 sh /tmp/evora-phase6b-sql.sh -d Evora -i /tmp/finance-dashboard-rename-email.sql
if($LASTEXITCODE -ne 0){throw 'Email update refused; preserve pending file for review'}
Move-Item -LiteralPath $pending -Destination (Join-Path $folder 'credentials.xml') -Force
$owner[0] | Add-Member -NotePropertyName loginEmail -NotePropertyValue $new -Force
$manifest | ConvertTo-Json -Depth 12 | Set-Content (Join-Path $folder 'owned.json') -Encoding UTF8
try {
    $pair=Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:5080/api/auth/login' -ContentType 'application/json' -Body (@{email=$new;password=$credentials['owner'].GetNetworkCredential().Password} | ConvertTo-Json -Compress) -TimeoutSec 15
    if($pair.user.id -ne $owner[0].id){throw 'Identity mismatch'}
    [void](Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:5080/api/auth/logout' -ContentType 'application/json' -Body (@{refreshToken=$pair.refreshToken} | ConvertTo-Json -Compress) -TimeoutSec 15)
    Write-Output 'PASS: short TEST email login verified; no secrets printed.'
} catch { Write-Error 'Email updated, but login verification failed. Local credentials are preserved; secret details withheld.'; exit 1 }
finally {$pair=$null;$credentials=$null}
