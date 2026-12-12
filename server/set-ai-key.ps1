# Prompts for the AI provider key (input is hidden) and writes it to server/.env.
# The key is never printed.
$envPath = Join-Path $PSScriptRoot '.env'
$secure = Read-Host -Prompt 'Paste your OpenAI API key (input hidden), then press Enter' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
if (-not $key) { Write-Host 'No key entered; nothing changed.' -ForegroundColor Yellow; exit 1 }
$lines = Get-Content -LiteralPath $envPath
$found = $false
$lines = $lines | ForEach-Object { if ($_ -match '^AI_API_KEY=') { $found = $true; "AI_API_KEY=$key" } else { $_ } }
if (-not $found) { $lines += "AI_API_KEY=$key" }
[IO.File]::WriteAllLines($envPath, $lines, (New-Object Text.UTF8Encoding $false))
$key = $null
Write-Host "Saved AI_API_KEY to server/.env ($((Get-Content -LiteralPath $envPath | Select-String '^AI_API_KEY=').Line.Length - 11) characters). You can close this tab." -ForegroundColor Green
