# Shared paths and helpers for the portable local PostgreSQL cluster.
# Override COLLAB_DOCS_PG_ROOT or COLLAB_DOCS_PG_PORT when using a different
# install location or port.

$ErrorActionPreference = 'Stop'

$PgVersion = '16'
if ($env:COLLAB_DOCS_PG_ROOT) {
  $PgRoot = $env:COLLAB_DOCS_PG_ROOT
} else {
  $PgRoot = Join-Path $env:LOCALAPPDATA 'collab-docs\postgres'
}

$PgBin = Join-Path (Join-Path $PgRoot $PgVersion) 'bin'
$PgData = Join-Path $PgRoot 'data'
$PgLog = Join-Path $PgRoot 'logs\postgres.log'

if ($env:COLLAB_DOCS_PG_PORT) {
  $PgPort = [int]$env:COLLAB_DOCS_PG_PORT
} else {
  $PgPort = 5432
}

function Assert-PgInstall {
  $pgCtl = Join-Path $PgBin 'pg_ctl.exe'
  if (-not (Test-Path -LiteralPath $pgCtl)) {
    throw "PostgreSQL $PgVersion was not found at '$PgBin'. Set COLLAB_DOCS_PG_ROOT to the portable install directory."
  }

  if (-not (Test-Path -LiteralPath (Join-Path $PgData 'PG_VERSION'))) {
    throw "PostgreSQL data directory was not found at '$PgData'."
  }
}

function Test-PgRunning {
  $pgCtl = Join-Path $PgBin 'pg_ctl.exe'
  & $pgCtl status -D $PgData *> $null
  return ($LASTEXITCODE -eq 0)
}
