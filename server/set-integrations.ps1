# Saves the credentials for Google Ads and Meta (Facebook + Instagram) in server/.env.
# WhatsApp is not here: each company connects its own number inside the site (Integrations).
# Secrets (client secrets, app secrets, tokens) are typed hidden and never printed. IDs are visible.
# Run it again any time to add or replace one platform; the others stay as they are.
$envPath = Join-Path $PSScriptRoot '.env'

function Read-Hidden([string]$prompt) {
  $s = Read-Host -Prompt "$prompt (input hidden)" -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
function Read-Visible([string]$prompt, [string]$default = '') {
  $v = (Read-Host -Prompt $(if ($default) { "$prompt [$default]" } else { $prompt })).Trim()
  if (-not $v) { $v = $default }
  return $v
}

# An ID saved earlier is offered as the default: press Enter to keep it. Never used for secrets.
function Get-Saved([string]$name) {
  $line = Get-Content -LiteralPath $envPath | Where-Object { $_ -match "^$name=" } | Select-Object -First 1
  if ($line) { return ($line -split '=', 2)[1].Trim() }
  return ''
}

Write-Host 'Which platform do you want to set up?' -ForegroundColor Cyan
Write-Host '  1) Google Ads'
Write-Host '  2) Facebook + Instagram + Meta Ads (one Meta app)'
do {
  $choice = (Read-Host 'Number (1-2)').Trim()
  if ($choice -notin '1', '2') { Write-Host 'Please type a single number: 1 or 2.' -ForegroundColor Yellow }
} while ($choice -notin '1', '2')

$values = [ordered]@{}
$note = ''
switch ($choice) {
  '1' {
    $values.GOOGLE_OAUTH_CLIENT_ID = Read-Visible 'OAuth Client ID (ends with .apps.googleusercontent.com)'
    $values.GOOGLE_OAUTH_CLIENT_SECRET = Read-Hidden 'OAuth Client Secret'
    $values.GOOGLE_ADS_DEVELOPER_TOKEN = Read-Hidden 'Google Ads developer token'
    $mcc = Read-Visible 'Manager (MCC) account ID, digits only (press Enter to skip)'
    $values.GOOGLE_ADS_LOGIN_CUSTOMER_ID = ($mcc -replace '[^0-9]', '')
    $note = 'In Google Cloud, the OAuth client must list this redirect URI: http://localhost:4000/api/integrations/oauth/google/callback'
  }
  '2' {
    $values.META_APP_ID = Read-Visible 'Meta App ID (digits)' (Get-Saved 'META_APP_ID')
    $values.META_APP_SECRET = Read-Hidden 'Meta App Secret'
    $values.META_LOGIN_CONFIG_ID = ((Read-Visible 'Facebook Login for Business Configuration ID (digits; press Enter if your app uses classic Facebook Login)' (Get-Saved 'META_LOGIN_CONFIG_ID')) -replace '[^0-9]', '')
    $note = 'In the Meta app, Facebook Login > Settings > Valid OAuth Redirect URIs must include: http://localhost:4000/api/integrations/oauth/meta/callback'
  }
}

$empty = @($values.Keys | Where-Object { -not $values[$_] -and $_ -notin 'GOOGLE_ADS_LOGIN_CUSTOMER_ID', 'META_LOGIN_CONFIG_ID' })
if ($empty.Count) { Write-Host "Missing: $($empty -join ', '). Nothing changed." -ForegroundColor Yellow; exit 1 }

$lines = @(Get-Content -LiteralPath $envPath)
foreach ($k in $values.Keys) {
  $found = $false
  $lines = @($lines | ForEach-Object { if ($_ -match "^$k=") { $found = $true; "$k=$($values[$k])" } else { $_ } })
  if (-not $found) { $lines += "$k=$($values[$k])" }
}
[IO.File]::WriteAllLines($envPath, $lines, (New-Object Text.UTF8Encoding $false))
$saved = ($values.Keys -join ', ')
$values = $null
Write-Host "Saved to server/.env: $saved (secrets not shown)." -ForegroundColor Green
Write-Host $note -ForegroundColor Cyan
Write-Host 'Restart the API, then open Integrations in the site and press Connect.' -ForegroundColor Green
