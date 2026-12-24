# Run in your own PowerShell terminal, not in an AI agent's captured terminal.
$ErrorActionPreference = 'Stop'
if (Test-Path variable:PSNativeCommandUseErrorActionPreference) { $PSNativeCommandUseErrorActionPreference = $false }
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$keys = @('TRADEFLOW_PG_TEST_ENABLED','TRADEFLOW_PG_TEST_HOST','TRADEFLOW_PG_TEST_USER','TRADEFLOW_PG_TEST_PASSWORD')
$previous = @{}
foreach ($key in $keys) { $previous[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
$confirmation = Read-Host 'Confirm this is a dedicated test-only Neon project with database tradeflow_test (type TEST)'
if ($confirmation -cne 'TEST') { throw 'Cancelled. No database connection made.' }
$hostName = (Read-Host 'Direct Neon hostname only (no URL, no pooler)').Trim()
if ($hostName -notmatch '^[A-Za-z0-9.-]+\.neon\.tech$' -or $hostName -match '-pooler') { throw 'Expected a direct Neon hostname ending in .neon.tech.' }
$role = (Read-Host 'Database role').Trim()
if ([string]::IsNullOrWhiteSpace($role)) { throw 'Database role is required.' }
$secret = Read-Host 'Database password (hidden)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
Push-Location $root
try {
    $env:TRADEFLOW_PG_TEST_ENABLED = 'true'
    $env:TRADEFLOW_PG_TEST_HOST = $hostName
    $env:TRADEFLOW_PG_TEST_USER = $role
    $env:TRADEFLOW_PG_TEST_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    & mvn -pl backend clean test '-Dtest=PostgreSQLTradingIT' '-Dsurefire.failIfNoSpecifiedTests=true'
    if ($LASTEXITCODE -ne 0) { throw "PostgreSQL integration tests failed (exit $LASTEXITCODE)." }
    $report = Join-Path $root 'backend/target/surefire-reports/TEST-com.tradeflow.PostgreSQLTradingIT.xml'
    if (-not (Test-Path -LiteralPath $report)) { throw 'Expected PostgreSQL test report not found.' }
    [xml]$xml = Get-Content -LiteralPath $report -Raw
    $suite = $xml.testsuite
    if ([int]$suite.tests -ne 10 -or [int]$suite.failures -ne 0 -or [int]$suite.errors -ne 0 -or [int]$suite.skipped -ne 0) {
        throw 'PostgreSQL suite did not pass all 10 expected tests.'
    }
    Write-Host 'PASS: 10/10 real PostgreSQL integration tests. Test schema retained for inspection.'
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secret.Dispose()
    foreach ($key in $keys) { [Environment]::SetEnvironmentVariable($key, $previous[$key], 'Process') }
    Pop-Location
}
