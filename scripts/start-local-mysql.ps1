$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$installation = Join-Path $project 'data/mysql-local'
$config = Join-Path $installation 'my.ini'
$mysql = Join-Path $installation 'mysql-8.4.13-winx64/bin/mysqld.exe'

if (!(Test-Path -LiteralPath $config) -or !(Test-Path -LiteralPath $mysql)) {
    throw 'Instalasi MySQL lokal BAYNET tidak ditemukan.'
}

$mysql = (Resolve-Path -LiteralPath $mysql).Path
$running = Get-Process -Name mysqld -ErrorAction SilentlyContinue | Where-Object Path -EQ $mysql
if (!$running) {
    $server = Start-Process -FilePath $mysql -ArgumentList ('--defaults-file="' + $config + '"') -WindowStyle Hidden -PassThru
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        $server.Refresh()
        if ($server.HasExited) { throw 'MySQL gagal dimulai. Periksa data/mysql-local/mysql-error.log.' }
        $connection = [System.Net.Sockets.TcpClient]::new()
        try {
            if ($connection.ConnectAsync('127.0.0.1', 3306).Wait(500) -and $connection.Connected) { break }
        } catch [System.AggregateException] {
            Start-Sleep -Seconds 1
        } finally {
            $connection.Dispose()
        }
    }
    if ($attempt -eq 30) { throw 'MySQL belum siap pada port 3306.' }
}

Push-Location -LiteralPath $project
try {
    npm.cmd start
} finally {
    Pop-Location
}
