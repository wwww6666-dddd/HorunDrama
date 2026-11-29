# HorunDrama 本机构建环境
#
# 用法（在当前 PowerShell 会话里点源，变量才会留在当前会话）：
#   . .\scripts\dev-env.ps1
#
# 作用：
#   1) 把 Windows PowerShell / Git / NSIS / signtool 加进 PATH；
#   2) 把 TEMP/TMP、Electron、electron-builder、pnpm 的缓存全部指到 D 盘；
#   3) 校验 node/pnpm/powershell/makensis/signtool/git 是否可用。
#
# 不改系统环境变量，不写注册表；只影响当前 PowerShell 进程及其子进程。

$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $repo 'package.json'))) {
  throw "dev-env.ps1 必须放在仓库根的 scripts/ 下：$PSScriptRoot"
}

function Add-PathEntry([string]$Path) {
  if ([string]::IsNullOrWhiteSpace($Path)) { return }
  if (-not (Test-Path -LiteralPath $Path)) {
    Write-Warning "路径不存在，跳过：$Path"
    return
  }
  $parts = $env:PATH -split ';' | Where-Object { $_ -ne '' }
  if ($parts -notcontains $Path) {
    $env:PATH = "$Path;$env:PATH"
  }
}

# 这些工具在机器上已有，只是当前工具 shell 的 PATH 被裁剪。
Add-PathEntry (Join-Path $env:SystemRoot 'System32')
Add-PathEntry (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0')
Add-PathEntry 'D:\git\Git\cmd'

# NSIS 优先用 electron-builder 缓存里的那一份；找不到再退回常见安装位置。
$nsisRoot = Join-Path $repo '.electron-builder-cache\nsis'
$nsis = Get-ChildItem -LiteralPath $nsisRoot -Directory -Filter 'nsis-*' -ErrorAction SilentlyContinue |
  ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Recurse -Filter 'makensis.exe' -File -ErrorAction SilentlyContinue } |
  Select-Object -First 1 -ExpandProperty FullName
if (-not $nsis) {
  $nsis = Get-ChildItem 'C:\Program Files (x86)\NSIS' -Recurse -Filter 'makensis.exe' -File -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty FullName
}
if ($nsis) { Add-PathEntry (Split-Path -Parent $nsis) }

# Windows SDK 的 signtool；版本目录可能变化，按已安装的 x64 版本取最新。
$signtool = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin' -Directory -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending |
  ForEach-Object { Join-Path $_.FullName 'x64\signtool.exe' } |
  Where-Object { Test-Path -LiteralPath $_ } |
  Select-Object -First 1
if ($signtool) { Add-PathEntry (Split-Path -Parent $signtool) }

# 所有临时/缓存目录固定到 D 盘，避免继续占用 C 盘。
$tempDir = Join-Path $repo '.tmp\temp'
$buildDir = Join-Path $repo '.tmp\build'
$electronCache = Join-Path $repo '.electron-cache'
$builderCache = Join-Path $repo '.electron-builder-cache'
$pnpmStore = Join-Path $repo '.pnpm-store'

foreach ($dir in @($tempDir, $buildDir, $electronCache, $builderCache, $pnpmStore)) {
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
}

$env:TEMP = $tempDir
$env:TMP = $tempDir
$env:HORUN_TEST_TMP = $tempDir
$env:HORUN_BUILD_TMP = $buildDir
$env:ELECTRON_CACHE = $electronCache
$env:electron_config_cache = $electronCache
$env:ELECTRON_BUILDER_CACHE = $builderCache
$env:PNPM_STORE_DIR = $pnpmStore

# 代码签名使用仓库里的自签名证书；不要让 electron-builder 自动去找本机证书。
$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'

# Electron 被某些工具以 ELECTRON_RUN_AS_NODE=1 启动时不会创建窗口；构建/启动前清掉。
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

$checks = [ordered]@{
  node          = 'node'
  pnpm          = 'pnpm'
  powershell    = 'powershell.exe'
  git           = 'git.exe'
  makensis      = 'makensis.exe'
  signtool      = 'signtool.exe'
}

Write-Host "[env] repo        = $repo"
Write-Host "[env] TEMP        = $env:TEMP"
Write-Host "[env] build tmp   = $env:HORUN_BUILD_TMP"
Write-Host "[env] electron    = $env:ELECTRON_CACHE"
Write-Host "[env] builder     = $env:ELECTRON_BUILDER_CACHE"
Write-Host "[env] pnpm store  = $env:PNPM_STORE_DIR"
Write-Host ''

$missing = @()
foreach ($name in $checks.Keys) {
  $cmd = Get-Command $checks[$name] -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cmd) {
    Write-Host ("[ok]   {0,-12} {1}" -f $name, $cmd.Source)
  } else {
    Write-Host ("[MISS] {0}" -f $name)
    $missing += $name
  }
}

if ($missing.Count -gt 0) {
  Write-Warning ("缺少工具：" + ($missing -join ', '))
} else {
  Write-Host '[env] 环境就绪'
}
