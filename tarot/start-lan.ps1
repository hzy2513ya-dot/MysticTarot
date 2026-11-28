param(
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'

$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) {
    throw 'Python was not found. Install Python 3 or run another static file server.'
}

$lanAddresses = Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object {
        $_.IPAddress -notlike '127.*' -and
        $_.AddressState -eq 'Preferred' -and
        $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL|Docker'
    } |
    Select-Object -ExpandProperty IPAddress -Unique

Write-Host ''
Write-Host 'Mystic Tarot LAN server' -ForegroundColor Cyan
Write-Host "Local: http://localhost:$Port/"
foreach ($address in $lanAddresses) {
    Write-Host "Phone: http://${address}:$Port/"
}
Write-Host ''
Write-Host 'Keep this window open while using the site on your phone.'
Write-Host 'Press Ctrl+C to stop.'
Write-Host ''

& $python.Source -m http.server $Port --bind 0.0.0.0 --directory $PSScriptRoot
