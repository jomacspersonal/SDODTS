param(
  [string]$MysqlBin = "C:\mysql\mysql-8.4.8-winx64\bin",
  [string]$DbHost = "127.0.0.1",
  [int]$Port = 3307,
  [string]$User = "root",
  [string]$Database = "dts",
  [string]$OutDir = "C:\backups\dts"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$out = Join-Path $OutDir "$Database-$ts.sql"
$mysqldump = Join-Path $MysqlBin "mysqldump.exe"

if (!(Test-Path $mysqldump)) { throw "mysqldump not found: $mysqldump" }

if (-not $env:MYSQL_PWD) {
  $secure = Read-Host "MySQL password for $User" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { $env:MYSQL_PWD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

& $mysqldump --host=$DbHost --port=$Port --user=$User --single-transaction --routines --triggers --databases $Database --result-file=$out
if ($LASTEXITCODE -ne 0) { throw "mysqldump failed with exit code $LASTEXITCODE" }
Write-Host "Backup created: $out"
Get-ChildItem $OutDir -Filter "$Database-*.sql" | Sort-Object LastWriteTime -Desc | Select-Object -Skip 30 | Remove-Item -Force -ErrorAction SilentlyContinue
