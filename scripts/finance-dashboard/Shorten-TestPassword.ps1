param([ValidateSet('owner','member','outsider')][string]$Account = 'owner')
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
Set-Location $root
try {
    . (Join-Path $root 'backend/scripts/Set-DevelopmentEnvironment.ps1')
    $folder = Join-Path $root '.artifacts/finance-dashboard-acceptance'
    $manifest = Get-Content (Join-Path $folder 'owned.json') -Raw | ConvertFrom-Json
    $credentials = Import-Clixml (Join-Path $folder 'credentials.xml')
    $credential = $credentials[$Account]
    $expected = @($manifest.users | Where-Object { $_.alias -eq $Account })
    $loginEmail = if ($expected.Count -eq 1 -and $expected[0].loginEmail) { $expected[0].loginEmail } else { "finance-test-$($manifest.tag)-$Account@integration.evora.test" }
    if ($expected.Count -ne 1 -or $credential.UserName -ne $loginEmail -or ($loginEmail -ne "finance-test-$($manifest.tag)-$Account@integration.evora.test" -and ($Account -ne 'owner' -or $loginEmail -ne 'test@evora.test'))) { throw 'Ownership check failed' }
    $base = 'http://127.0.0.1:5080'
    function Post($path,$body,$headers = @{}) { Invoke-RestMethod -Method Post -Uri ($base+$path) -ContentType 'application/json' -Body ($body | ConvertTo-Json -Compress) -Headers $headers -TimeoutSec 15 }
    $old = Post '/api/auth/login' @{email=$credential.UserName;password=$credential.GetNetworkCredential().Password}
    if ($old.user.id -ne $expected[0].id -or $old.user.displayName -ne "TEST Finance Dashboard $Account") { throw 'Owned account identity mismatch' }
    $alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        do {
            $builder = New-Object Text.StringBuilder
            $byte = New-Object byte[] 1
            while ($builder.Length -lt 12) {
                $rng.GetBytes($byte)
                if ($byte[0] -lt ([Math]::Floor(256 / $alphabet.Length) * $alphabet.Length)) { [void]$builder.Append($alphabet[$byte[0] % $alphabet.Length]) }
            }
            $password = $builder.ToString()
        } while (@($password.ToCharArray() | Select-Object -Unique).Count -lt 4 -or $password -notmatch '[a-z]' -or $password -notmatch '[2-9]')
    } finally { $rng.Dispose() }
    # Keep a DPAPI-protected recovery copy before consuming a one-time reset token.
    $credentials[$Account] = New-Object Management.Automation.PSCredential($credential.UserName,(ConvertTo-SecureString $password -AsPlainText -Force))
    $pending = Join-Path $folder 'credentials.pending.xml'
    if (Test-Path $pending) { throw 'Pending credential recovery exists; review before another reset' }
    $credentials | Export-Clixml $pending
    [void](Post '/api/auth/forgot-password' @{email=$credential.UserName})
    $key = [Environment]::GetEnvironmentVariable('Auth__DevelopmentResetKey','Process')
    if ([string]::IsNullOrEmpty($key)) { throw 'Development reset key unavailable' }
    $delivery = Post '/api/dev/auth/reset-token' @{email=$credential.UserName} @{'X-Evora-Dev-Key'=$key}
    [void](Post '/api/auth/reset-password' @{token=$delivery.token;newPassword=$password})
    Move-Item -LiteralPath $pending -Destination (Join-Path $folder 'credentials.xml') -Force
    $pair = Post '/api/auth/login' @{email=$credential.UserName;password=$password}
    if ($pair.user.id -ne $expected[0].id) { throw 'Login identity mismatch' }
    [void](Post '/api/auth/logout' @{refreshToken=$pair.refreshToken})
    @{ Account=$Account;PasswordLength=12;ResetViaExistingDevelopmentAPI=$true;LoginVerified=$true;FinanceWriteRequestsMade=0 } | ConvertTo-Json | Set-Content (Join-Path $folder 'password-reset-result.json')
    Write-Output 'PASS: only the owned TEST password reset to 12 random characters; login verified. No credential/token printed.'
} catch {
    Write-Error 'TEST password operation stopped. No secret details printed. If credentials.pending.xml exists, preserve it for recovery.'
    exit 1
} finally { $password=$null; $old=$null; $pair=$null; $delivery=$null; $key=$null; $credentials=$null; $credential=$null }
