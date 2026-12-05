# Starts the portable PostgreSQL cluster used by local development.
# The cluster runs as a background process, not a Windows service.

. (Join-Path $PSScriptRoot 'pg-common.ps1')

Assert-PgInstall

if (Test-PgRunning) {
  Write-Host "PostgreSQL is already running on 127.0.0.1:$PgPort."
  exit 0
}

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $PgLog) | Out-Null

Write-Host "Starting PostgreSQL from $PgData ..."
& (Join-Path $PgBin 'pg_ctl.exe') start -D $PgData -l $PgLog -w
if ($LASTEXITCODE -ne 0) {
  $exitCode = $LASTEXITCODE
  if (Test-Path -LiteralPath $PgLog) {
    Get-Content -LiteralPath $PgLog -Tail 40
  }
  exit $exitCode
}

& (Join-Path $PgBin 'pg_isready.exe') -h 127.0.0.1 -p $PgPort
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Write-Host "PostgreSQL is ready at 127.0.0.1:$PgPort."
