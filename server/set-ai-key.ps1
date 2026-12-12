# Chooses the AI provider and prompts for its key (input is hidden), then writes both to server/.env.
# The key is never printed.
$envPath = Join-Path $PSScriptRoot '.env'

Write-Host 'Choose the AI provider:' -ForegroundColor Cyan
Write-Host '  1) Google Gemini   (key from aistudio.google.com/apikey, has a free tier)'
Write-Host '  2) OpenAI          (key from platform.openai.com/api-keys, starts with sk-)'
Write-Host '  3) Anthropic Claude (key from console.anthropic.com, starts with sk-ant-)'
do {
  $choice = (Read-Host 'Number (1-3)').Trim()
  if ($choice -notin '1', '2', '3') { Write-Host 'Please type a single number: 1, 2 or 3.' -ForegroundColor Yellow }
} while ($choice -notin '1', '2', '3')
$provider = @{ '1' = 'gemini'; '2' = 'openai'; '3' = 'anthropic' }[$choice]

$secure = Read-Host -Prompt 'Paste the API key (input hidden), then press Enter' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
if (-not $key) { Write-Host 'No key entered; nothing changed.' -ForegroundColor Yellow; exit 1 }
if ($provider -eq 'openai' -and -not $key.StartsWith('sk-')) { Write-Host 'Note: OpenAI keys usually start with sk-. Saving anyway.' -ForegroundColor Yellow }

# Replace (or add) the three AI lines; AI_MODEL is cleared so the provider's default model is used.
$values = [ordered]@{ AI_PROVIDER = $provider; AI_API_KEY = $key; AI_MODEL = '' }
$lines = @(Get-Content -LiteralPath $envPath)
foreach ($k in $values.Keys) {
  $found = $false
  $lines = @($lines | ForEach-Object { if ($_ -match "^$k=") { $found = $true; "$k=$($values[$k])" } else { $_ } })
  if (-not $found) { $lines += "$k=$($values[$k])" }
}
[IO.File]::WriteAllLines($envPath, $lines, (New-Object Text.UTF8Encoding $false))
$len = $key.Length
$key = $null; $values = $null
Write-Host "Saved: AI_PROVIDER=$provider, AI_API_KEY ($len characters, not shown). Restart the API to apply." -ForegroundColor Green
