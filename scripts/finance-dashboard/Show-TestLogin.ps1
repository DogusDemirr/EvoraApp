param([ValidateSet('owner','member','outsider')][string]$Account = 'owner')
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$credentials = Import-Clixml (Join-Path $root '.artifacts/finance-dashboard-acceptance/credentials.xml')
$credential = $credentials[$Account]
if ($credential -isnot [Management.Automation.PSCredential]) { throw 'Local test credentials unavailable for this Windows user.' }
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object Windows.Forms.Form
$form.Text = "EVORA TEST login - $Account"; $form.Width = 620; $form.Height = 210; $form.StartPosition = 'CenterScreen'
$email = New-Object Windows.Forms.TextBox
$email.Left = 18; $email.Top = 22; $email.Width = 560; $email.ReadOnly = $true; $email.Text = $credential.UserName
$password = New-Object Windows.Forms.TextBox
$password.Left = 18; $password.Top = 65; $password.Width = 560; $password.ReadOnly = $true; $password.UseSystemPasswordChar = $true
$password.Text = $credential.GetNetworkCredential().Password
$show = New-Object Windows.Forms.CheckBox
$show.Left = 18; $show.Top = 110; $show.Width = 400; $show.Text = 'Show TEST password locally / TEST parolasini goster'
$show.Add_CheckedChanged({ $password.UseSystemPasswordChar = -not $show.Checked })
$form.Controls.AddRange(@($email,$password,$show))
try { [void]$form.ShowDialog() } finally { $password.Text = ''; $email.Text = ''; $credential = $null; $credentials = $null; $form.Dispose() }
