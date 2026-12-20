<#
  《欲色浸染》Orca 桌面皮肤 —— 一键挂载 / 卸载 / 查状态
  复用 inject.mjs（零依赖 CDP 注入，不碰 app.asar）。

  用法：
    .\apply-skin.ps1 -Status                  # 看端口与注入状态（安全，不改任何东西）
    .\apply-skin.ps1 -Apply                   # 端口已开着就直接注入（不重启 Orca）
    .\apply-skin.ps1 -Apply -Port 9336        # 指定端口
    .\apply-skin.ps1 -Apply -Watch            # 注入后监听 theme.css / assets 改动热重载
    .\apply-skin.ps1 -Revert                  # 无损卸载
    .\apply-skin.ps1 -Restart                 # 【会断当前会话】带调试端口重启 Orca 并注入

  注意：Orca 没带 --remote-debugging-port 启动时，CDP 注入没有入口。
  想挂到正在跑的 Orca 上只能重启一次（-Restart，会断当前会话）。
  Orca 更新/重启后端口消失、注入失效，需要重新 -Apply / -Restart。
#>
param(
  [switch]$Status,
  [switch]$Apply,
  [switch]$Revert,
  [switch]$Restart,
  [switch]$Watch,
  [int]$Port = 9336
)

$ErrorActionPreference = 'Continue'
$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$here    = Split-Path -Parent $MyInvocation.MyCommand.Path
$inject  = Join-Path $here 'inject.mjs'
$exe     = Join-Path $env:LOCALAPPDATA 'Programs\orca\Orca.exe'
$logDir  = Join-Path $here 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ('apply-{0}.log' -f (Get-Date -Format 'yyyyMMdd-HHmmss'))

function W($msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $msg
  Write-Host $line
  Add-Content -Path $log -Value $line -Encoding UTF8
}

function Test-Devtools([int]$p) {
  # 真活着的判据：/json/version 能回 JSON（僵尸监听会 LISTEN 但永不回）
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$p/json/version" -TimeoutSec 4 -UseBasicParsing -ErrorAction Stop
    return ($r.StatusCode -eq 200 -and $r.Content -match 'webSocketDebuggerUrl')
  } catch { return $false }
}

function Get-MainProc {
  Get-CimInstance Win32_Process -Filter "Name='Orca.exe'" | Where-Object {
    $c = $_.CommandLine
    if (-not $c) { return $false }
    if ($c -like '*--type=*') { return $false }
    if ($c -like '*daemon-entry.js*') { return $false }
    return ($c -like ('*' + $exe + '*'))
  } | Select-Object -First 1
}

if (-not (Test-Path $inject)) { Write-Host "找不到注入器: $inject"; exit 2 }

# ---------- Status ----------
if ($Status -or (-not $Apply -and -not $Revert -and -not $Restart)) {
  $main = Get-MainProc
  $alive = Test-Devtools $Port
  Write-Host "Orca 主进程 : $(if($main){$main.ProcessId}else{'未运行'})"
  Write-Host "带调试端口  : $(if($main){($main.CommandLine -like "*remote-debugging-port=$Port*")}else{$false}) (port $Port)"
  Write-Host "端口在听    : $alive"
  if ($alive) {
    $out = & node $inject --port=$Port --target=Orca --status 2>&1 | Out-String
    $state = '未知'
    if ($out -match 'injected: true') { $state = '已注入' }
    elseif ($out -match 'injected: false') { $state = '未注入' }
    if ($out -match '执行失败') { $state = "查询报错: $($out.Trim())" }
    Write-Host "皮肤状态    : $state"
  } else {
    Write-Host "皮肤状态    : 无法查询（端口没开）"
  }
  exit 0
}

# ---------- Revert ----------
if ($Revert) {
  if (-not (Test-Devtools $Port)) { Write-Host "端口 $Port 没开，无法卸载"; exit 2 }
  & node $inject --port=$Port --target=Orca --remove 2>&1 | ForEach-Object { W $_ }
  exit $LASTEXITCODE
}

# ---------- Restart（带端口重启 + 注入） ----------
if ($Restart) {
  W "=== 带调试端口重启 Orca（端口 $Port），当前会话会断 ==="
  $main = Get-MainProc
  if ($main) {
    W "关掉 Orca 主进程 $($main.ProcessId)"
    Stop-Process -Id $main.ProcessId -Force -ErrorAction SilentlyContinue
    for ($i = 0; $i -lt 30; $i++) {
      if (@(Get-Process -Name Orca -ErrorAction SilentlyContinue).Count -eq 0) { break }
      Start-Sleep -Seconds 1
    }
    Start-Sleep -Seconds 2
  }
  Start-Process -FilePath $exe -ArgumentList @("--remote-debugging-port=$Port") -WorkingDirectory (Split-Path $exe)
  for ($i = 1; $i -le 30; $i++) {
    Start-Sleep -Seconds 2
    if (Test-Devtools $Port) { break }
  }
  if (-not (Test-Devtools $Port)) { W "!! 端口 $Port 没起来，注入失败"; exit 1 }
  Start-Sleep -Seconds 4
  & node $inject --port=$Port --target=Orca 2>&1 | ForEach-Object { W $_ }
  W "=== 完成，日志: $log ==="
  exit 0
}

# ---------- Apply（端口已开，不重启） ----------
if ($Apply) {
  if (-not (Test-Devtools $Port)) {
    W "端口 $Port 没开：正在跑的 Orca 没带调试端口，CDP 注入没有入口。"
    W "要挂上去请用 .\apply-skin.ps1 -Restart（会断当前会话）。"
    exit 3
  }
  if ($Watch) {
    & node $inject --port=$Port --target=Orca --watch
    exit $LASTEXITCODE
  }
  & node $inject --port=$Port --target=Orca 2>&1 | ForEach-Object { W $_ }
  exit $LASTEXITCODE
}
