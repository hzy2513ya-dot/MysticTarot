param(
    [string]$EdgePath = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $EdgePath)) {
    Write-Host "Edge not found: $EdgePath" -ForegroundColor Red
    exit 2
}

$page = Join-Path $PSScriptRoot 'ai-integration.html'
if (-not (Test-Path $page)) {
    Write-Host "Integration page not found: $page" -ForegroundColor Red
    exit 2
}

$url = 'file:///' + ($page -replace '\\', '/')
$id = [guid]::NewGuid().ToString('N')
$out = Join-Path $env:TEMP ('tarot-ai-integration-' + $id + '.html')
$profile = Join-Path $env:TEMP ('tarot-edge-profile-' + $id)

$cmd = 'cmd /c ""' + $EdgePath + '" --headless=new --no-sandbox --disable-gpu --no-first-run ' +
    '--disable-crash-reporter --user-data-dir="' + $profile + '" --virtual-time-budget=12000 ' +
    '--dump-dom "' + $url + '" > "' + $out + '" 2>nul"'

cmd /c $cmd | Out-Null
Start-Sleep -Milliseconds 1500

if (-not (Test-Path $out)) {
    Write-Host 'No DOM output from Edge.' -ForegroundColor Red
    exit 2
}

$dom = Get-Content $out -Raw -Encoding UTF8
$match = [regex]::Match($dom, '(?s)<pre id="result">(.*?)</pre>')
if (-not $match.Success) {
    Write-Host 'Could not find #result in DOM.' -ForegroundColor Red
    Write-Host $dom.Substring(0, [Math]::Min(800, $dom.Length))
    exit 2
}

$text = $match.Groups[1].Value
$text = $text.Replace('&lt;', '<').Replace('&gt;', '>').Replace('&amp;', '&').Replace('&quot;', '"')
$text = $text.Trim()

Write-Host $text

if ($text -match 'PASS=(\d+);FAIL=(\d+)') {
    $failCount = [int]$matches[2]
    if ($failCount -gt 0) { exit 1 }
    exit 0
}

Write-Host 'Could not parse test summary.' -ForegroundColor Red
exit 2
