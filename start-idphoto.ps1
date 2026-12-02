$ErrorActionPreference = 'Continue'

$port  = 5173
$url   = "http://127.0.0.1:$port/"
$root  = Split-Path -Parent $MyInvocation.MyCommand.Definition
$dist  = Join-Path $root 'dist'
$index = Join-Path $dist 'index.html'

Set-Location -LiteralPath $root
try { $Host.UI.RawUI.WindowTitle = '方寸 · 证件照工作台' } catch {}

Write-Host ''
Write-Host '  ================================================' -ForegroundColor DarkGray
Write-Host '     方寸 · 证件照工作台    本地一键启动' -ForegroundColor Cyan
Write-Host '  ================================================' -ForegroundColor DarkGray
Write-Host ''

function Test-Server([string]$u) {
    try {
        $resp = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
        return ($resp.StatusCode -eq 200)
    } catch {
        return $false
    }
}

if (-not (Test-Path -LiteralPath $index)) {
    Write-Host '  [错误] 未找到已构建的页面：dist\index.html' -ForegroundColor Red
    Write-Host '         本启动器直接运行打包好的版本，无需安装 Node.js。' -ForegroundColor Red
    Write-Host '         若你修改过源码，需要重新构建一次：npm run build' -ForegroundColor Red
    Write-Host ''
    Read-Host '  按回车键退出'
    exit 1
}

if (Test-Server $url) {
    Write-Host '  [提示] 服务已在运行，正在打开页面...' -ForegroundColor Yellow
    Start-Process $url
    Start-Sleep -Seconds 2
    exit 0
}

$py = $null
$c = Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python*\python.exe') -ErrorAction SilentlyContinue |
     Sort-Object FullName -Descending | Select-Object -First 1
if ($c) { $py = $c.FullName }
if (-not $py) {
    $c = Get-ChildItem -Path (Join-Path $env:ProgramFiles 'Python*\python.exe') -ErrorAction SilentlyContinue |
         Sort-Object FullName -Descending | Select-Object -First 1
    if ($c) { $py = $c.FullName }
}
if (-not $py) {
    $cmd = Get-Command python.exe -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source -notlike '*WindowsApps*') { $py = $cmd.Source }
}

if (-not $py) {
    Write-Host '  [错误] 未检测到 Python。' -ForegroundColor Red
    Write-Host '         本启动器需要一个本地网页服务，请安装 Python 3（安装时勾选 Add to PATH）：' -ForegroundColor Red
    Write-Host '         https://www.python.org/downloads/' -ForegroundColor Red
    Write-Host ''
    Read-Host '  按回车键退出'
    exit 1
}

Write-Host "  [信息] 使用 Python：$py" -ForegroundColor DarkGray
Write-Host '  [提示] 正在启动本地服务，就绪后会自动打开浏览器...' -ForegroundColor Yellow
Write-Host '         使用期间请保留本窗口，关闭本窗口即可停止服务。' -ForegroundColor DarkGray
Write-Host ''

$child = Start-Process -FilePath $py `
    -ArgumentList @('-m', 'http.server', "$port", '--bind', '127.0.0.1', '--directory', $dist) `
    -WorkingDirectory $root -NoNewWindow -PassThru

$ready = $false
for ($i = 0; $i -lt 60; $i++) {
    if ($child.HasExited) { break }
    if (Test-Server $url) { $ready = $true; break }
    Start-Sleep -Milliseconds 400
}

if ($ready) {
    Start-Process $url
    Write-Host ''
    Write-Host '  [OK] 已启动，页面已在浏览器中打开' -ForegroundColor Green
    Write-Host "       地址：$url" -ForegroundColor Green
} else {
    Write-Host ''
    Write-Host '  [错误] 服务未能启动。' -ForegroundColor Red
    Write-Host "         常见原因：端口 $port 已被其他程序占用。" -ForegroundColor Red
}

Write-Host ''

if (-not $child.HasExited) {
    Wait-Process -Id $child.Id -ErrorAction SilentlyContinue
}

Write-Host '  服务已停止，可以关闭本窗口。' -ForegroundColor DarkGray
Start-Sleep -Seconds 3
