# Reports whether the portable PostgreSQL cluster is running.

. (Join-Path $PSScriptRoot 'pg-common.ps1')

Assert-PgInstall

if (Test-PgRunning) {
  Write-Host 'Status: running'
} else {
  Write-Host 'Status: stopped'
}

& (Join-Path $PgBin 'pg_isready.exe') -h 127.0.0.1 -p $PgPort

Write-Host "Data directory: $PgData"
Write-Host "Log file:       $PgLog"
