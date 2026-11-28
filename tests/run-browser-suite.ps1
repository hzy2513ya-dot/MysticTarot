$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
# Uses `node` and `pnpm.cmd` from PATH by default. Set NODE_EXE / PNPM_CLI to
# point at specific binaries (for example in CI with a pinned toolchain).
$node = if ($env:NODE_EXE) { $env:NODE_EXE } else { 'node' }
$pnpm = $env:PNPM_CLI
$db = Join-Path $root 'data\browser-test.db'
$serverLog = Join-Path $root 'data\browser-test-server.log'
$serverErr = Join-Path $root 'data\browser-test-server.err.log'
$base = 'http://127.0.0.1:3100'

if (-not $pnpm -and -not (Get-Command pnpm.cmd -ErrorAction SilentlyContinue)) {
    throw 'pnpm was not found. Install pnpm 10+ or set PNPM_CLI to the pnpm.mjs path.'
}

function Remove-TestDatabase {
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        $locked = $false
        foreach ($path in @($db, "$db-wal", "$db-shm")) {
            if (Test-Path -LiteralPath $path) {
                try {
                    Remove-Item -LiteralPath $path -Force -ErrorAction Stop
                } catch {
                    $locked = $true
                }
            }
        }
        if (-not $locked) { return }
        Start-Sleep -Milliseconds 500
    }
    throw "Could not remove test database (still locked): $db"
}

function Stop-TestServer($process) {
    if ($null -eq $process) { return }
    try {
        if (-not $process.HasExited) {
            & taskkill.exe /PID $process.Id /T /F | Out-Null
            $process.WaitForExit(10000) | Out-Null
        }
    } catch {}
    Start-Sleep -Milliseconds 500
}

function Start-TestServer {
    $serverJs = Join-Path $root 'dist\server\src\server.js'
    $command = '/c ""' + $node + '" "' + $serverJs + '" > "' + $serverLog + '" 2> "' + $serverErr + '""'
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $env:ComSpec
    $psi.Arguments = $command
    $psi.WorkingDirectory = $root
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    return [System.Diagnostics.Process]::Start($psi)
}

Remove-TestDatabase
Remove-Item -LiteralPath $serverLog, $serverErr -Force -ErrorAction SilentlyContinue

$env:DB_PATH = $db
$env:PORT = '3100'
$env:AI_PROVIDER = 'mock'
$env:ALLOW_GUEST_CREATION = 'false'
$env:APP_ORIGIN = ''
$env:ADMIN_EMAIL = 'admin@example.com'
$env:ADMIN_PASSWORD = 'AdminPass123'

$server = $null
$failed = 0
Push-Location $root
try {
    Write-Host '== build =='
    if ($pnpm) { & $node $pnpm build } else { pnpm.cmd build }
    if ($LASTEXITCODE -ne 0) { throw 'build failed' }

    Write-Host '== create isolated admin =='
    & $node (Join-Path $root 'dist\server\scripts\create-admin.js')
    if ($LASTEXITCODE -ne 0) { throw 'create-admin failed' }

    Write-Host '== start isolated server =='
    $server = Start-TestServer

    $ready = $false
    for ($i = 0; $i -lt 80; $i++) {
        try {
            $health = Invoke-RestMethod -Uri "$base/api/v1/health" -TimeoutSec 2
            if ($health.ok) { $ready = $true; break }
        } catch {}
        Start-Sleep -Milliseconds 250
    }
    if (-not $ready) {
        if (Test-Path -LiteralPath $serverErr) { Get-Content -LiteralPath $serverErr -Tail 80 }
        throw 'isolated server did not become ready'
    }
    Write-Host "isolated server ready at $base"

    $tests = @(
        'tests\seed-admin-data.mjs',
        'tests\browser-auth-smoke.mjs',
        'tests\browser-page-smoke.mjs',
        'tests\browser-draw-smoke.mjs',
        'tests\browser-spread-smoke.mjs',
        'tests\browser-admin-smoke.mjs'
    )
    foreach ($test in $tests) {
        Write-Host "== $test =="
        & $node (Join-Path $root $test) $base
        if ($LASTEXITCODE -ne 0) {
            $failed++
            Write-Host "FAILED: $test"
        }
    }
} finally {
    Stop-TestServer $server
    Pop-Location
    Remove-TestDatabase
    Remove-Item -LiteralPath $serverLog, $serverErr -Force -ErrorAction SilentlyContinue
}

Write-Host "BROWSER_SUITE_FAILED=$failed"
if ($failed -gt 0) { exit 1 }
exit 0
