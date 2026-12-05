# Stops the portable PostgreSQL cluster used by local development.

. (Join-Path $PSScriptRoot 'pg-common.ps1')

Assert-PgInstall

if (-not (Test-PgRunning)) {
  Write-Host 'PostgreSQL is not running.'
  exit 0
}

Write-Host "Stopping PostgreSQL at $PgData ..."
& (Join-Path $PgBin 'pg_ctl.exe') stop -D $PgData -m fast -w
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Write-Host 'PostgreSQL stopped.'
