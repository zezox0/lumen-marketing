# Configures outgoing email (used for password-reset codes) in server/.env.
# The SMTP password is typed hidden and never printed.
$envPath = Join-Path $PSScriptRoot '.env'

Write-Host 'Choose your email provider:' -ForegroundColor Cyan
Write-Host '  1) Gmail            (smtp.gmail.com, needs an App Password)'
Write-Host '  2) Outlook / Office 365 (smtp.office365.com)'
Write-Host '  3) SendGrid         (smtp.sendgrid.net, user = apikey)'
Write-Host '  4) Other SMTP server'
do {
  $choice = (Read-Host 'Number (1-4)').Trim()
  if ($choice -notin '1', '2', '3', '4') { Write-Host 'Please type a single number: 1, 2, 3 or 4.' -ForegroundColor Yellow }
} while ($choice -notin '1', '2', '3', '4')
switch ($choice) {
  '1' { $smtpHost = 'smtp.gmail.com';     $port = '465'; $secure = 'true' }
  '2' { $smtpHost = 'smtp.office365.com'; $port = '587'; $secure = 'false' }
  '3' { $smtpHost = 'smtp.sendgrid.net';  $port = '587'; $secure = 'false' }
  default {
    $smtpHost = Read-Host 'SMTP host (e.g. smtp.mailgun.org)'
    $port = Read-Host 'Port (465 for SSL, 587 for STARTTLS)'
    $secure = if ($port -eq '465') { 'true' } else { 'false' }
  }
}
$defaultUser = if ($choice -eq '3') { 'apikey' } else { '' }
$user = Read-Host "SMTP username $(if ($defaultUser) { "[$defaultUser]" } else { '(usually your full email address)' })"
if (-not $user) { $user = $defaultUser }
$secureIn = Read-Host -Prompt 'SMTP password / App Password / API key (input hidden)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureIn)
try { $pass = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
if ($choice -eq '1') { $pass = $pass -replace '\s', '' }  # Gmail shows App Passwords in groups of four
$fromAddr = Read-Host "Sender address [$user]"
if (-not $fromAddr) { $fromAddr = $user }
$fromName = Read-Host 'Sender name [Lumen]'
if (-not $fromName) { $fromName = 'Lumen' }
if (-not $smtpHost -or -not $user -or -not $pass) { Write-Host 'Missing values; nothing changed.' -ForegroundColor Yellow; exit 1 }

$values = [ordered]@{
  SMTP_HOST = $smtpHost; SMTP_PORT = $port; SMTP_SECURE = $secure
  SMTP_USER = $user; SMTP_PASS = $(if ($pass -match "^[A-Za-z0-9_.\-]+$" -or $pass -match "'") { $pass } else { "'$pass'" }); MAIL_FROM = "`"$fromName <$fromAddr>`""
}
$lines = @(Get-Content -LiteralPath $envPath | Where-Object { $_ -notmatch '^(SMTP_HOST|SMTP_PORT|SMTP_SECURE|SMTP_USER|SMTP_PASS|MAIL_FROM|SMTP_ALLOW_INSECURE)=' })
$lines += ''
$lines += '# Outgoing email (set by set-smtp.ps1)'
foreach ($k in $values.Keys) { $lines += "$k=$($values[$k])" }
[IO.File]::WriteAllLines($envPath, $lines, (New-Object Text.UTF8Encoding $false))
$pass = $null
Write-Host "Saved SMTP settings for $smtpHost to server/.env (password not shown). Restart the API to apply." -ForegroundColor Green
