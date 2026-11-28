param(
    [string]$BaseUrl = 'http://127.0.0.1:3000'
)

$ErrorActionPreference = 'Stop'

# Uses `node` from PATH by default; set NODE_EXE to point at a specific binary.
$node = if ($env:NODE_EXE) { $env:NODE_EXE } else { 'node' }

& $node (Join-Path $PSScriptRoot 'browser-page-smoke.mjs') $BaseUrl
exit $LASTEXITCODE
