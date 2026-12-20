<#
.SYNOPSIS
    安全增量导入 agent-purge (v0.2.42) + 21 套人设 + 23 个 ZCode 技能 + 防白屏与 Croli 宿主适配补丁。
.DESCRIPTION
    特点：
    1. 绝不覆盖本机已有的 state.json、footprints.json、stash 与其他宿主接管状态。
    2. 幂等可重复运行（换机部署，或 npm update -g agent-purge 升级后补回补丁均可直接执行）。
    3. 全程直调 node.exe 与 npm.cmd，不受 PowerShell 执行策略拦截，并将补丁同步至 ~/.agent-purge/patches。
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-agent-purge.ps1
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-agent-purge.ps1 -SkipZCodeSwitch
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-agent-purge.ps1 -Reinstall -RecreateShortcut
#>
[CmdletBinding()]
param(
    [switch]$Reinstall,
    [switch]$SkipSkills,
    [switch]$SkipZCodeSwitch,
    [switch]$SkipPatches,
    [switch]$RecreateShortcut
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptDir
$srcDir = Join-Path $repoRoot 'agent-purge\src'
$srcPersonas = Join-Path $repoRoot 'agent-purge\personas'
$srcPatches = Join-Path $repoRoot 'agent-purge\patches'
$srcSkills = Join-Path $repoRoot 'zcode\skills'

foreach ($required in @($srcPersonas, $srcPatches)) {
    if (-not (Test-Path -LiteralPath $required)) {
        throw "缺少必要目录：$required"
    }
}
if (-not $SkipSkills -and -not (Test-Path -LiteralPath $srcSkills)) {
    throw "缺少 ZCode 技能目录：$srcSkills"
}

$nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCmd) { $nodeCmd = Get-Command node -ErrorAction SilentlyContinue }
if (-not $nodeCmd) {
    throw '未在 PATH 中找到 node.exe，请先安装 Node.js 20+。'
}
$nodeExe = $nodeCmd.Source

$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCmd) { $npmCmd = Get-Command npm -ErrorAction SilentlyContinue }
if (-not $npmCmd) {
    throw '未在 PATH 中找到 npm，请确认 Node.js 安装完整。'
}
$npmExe = $npmCmd.Source

$npmPrefix = (& $npmExe prefix -g).Trim()
if ($LASTEXITCODE -ne 0 -or -not $npmPrefix) {
    throw "获取全局 npm 目录失败 (exit=$LASTEXITCODE)"
}

$apDir = Join-Path $npmPrefix 'node_modules\agent-purge'
$apEntry = Join-Path $apDir 'bin\agent-purge.mjs'
$apIcon = Join-Path $apDir 'web\assets\agent-purge.ico'

Write-Host '============================================================'
Write-Host ' agent-purge + ZCode 安全增量一键导入'
Write-Host '============================================================'

# [1/6] 按需安装 agent-purge（离线内置 v0.2.42，已预带补丁）
if ($Reinstall -or -not (Test-Path -LiteralPath $apEntry)) {
    if (-not (Test-Path -LiteralPath $srcDir)) {
        throw "未找到离线源码包：$srcDir"
    }
    Write-Host '[1/6] 正在从仓库内置源码包安装 agent-purge 全局命令...'
    & $npmExe install -g $srcDir
    if ($LASTEXITCODE -ne 0) { throw "npm install -g 失败 (exit=$LASTEXITCODE)" }
} else {
    $ver = (& $nodeExe -e "console.log(require(process.argv[1]).version)" (Join-Path $apDir 'package.json')).Trim()
    Write-Host "[1/6] 检测到本机已安装 agent-purge v$ver，跳过覆盖安装（如需用仓库版重装请加 -Reinstall）。"
}

# [2/6] 增量导入人设（保留本机 state.json / footprints.json / stash / active.md 与自定义 neutral.md）
Write-Host '[2/6] 安全增量导入人设至 ~/.agent-purge/personas（保留现有状态与还原记录）...'
$apHome = Join-Path $env:USERPROFILE '.agent-purge'
$dstPersonas = Join-Path $apHome 'personas'
New-Item -ItemType Directory -Path $dstPersonas -Force | Out-Null

$neutralSrc = Join-Path $srcPersonas 'neutral.md'
$neutralDst = Join-Path $dstPersonas 'neutral.md'
if ((Test-Path -LiteralPath $neutralSrc) -and -not (Test-Path -LiteralPath $neutralDst)) {
    Copy-Item -LiteralPath $neutralSrc -Destination $neutralDst -Force
}

$copiedPersonas = 0
Get-ChildItem -LiteralPath $srcPersonas -File -Filter '*.md' |
    Where-Object { $_.Name -notin @('active.md', 'neutral.md') } |
    ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $dstPersonas $_.Name) -Force
        $copiedPersonas += 1
    }
$totalPersonas = (Get-ChildItem -LiteralPath $dstPersonas -File -Filter '*.md' | Where-Object { $_.Name -ne 'active.md' }).Count
Write-Host "      已同步 $copiedPersonas 套自定义人设（本机当前共 $totalPersonas 套人设）。"

# [3/6] 增量导入 23 个 ZCode 技能（保留本机原有其他技能）
if ($SkipSkills) {
    Write-Host '[3/6] 已指定 -SkipSkills，跳过 ZCode 技能导入。'
} else {
    Write-Host '[3/6] 安全增量导入 ZCode 技能至 ~/.zcode/skills（保留原有技能）...'
    $zcHome = Join-Path $env:USERPROFILE '.zcode'
    $dstSkills = Join-Path $zcHome 'skills'
    New-Item -ItemType Directory -Path $dstSkills -Force | Out-Null

    $copiedSkills = 0
    Get-ChildItem -LiteralPath $srcSkills -Directory | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $dstSkills $_.Name) -Recurse -Force
        $copiedSkills += 1
    }
    $totalSkills = (Get-ChildItem -LiteralPath $dstSkills -Directory).Count
    Write-Host "      已同步 $copiedSkills 个技能目录（本机 ~/.zcode/skills 当前共 $totalSkills 个技能）。"
}

# [4/6] 安全切换 ZCode 人设为 zcode-agents-53（不动其他宿主）
if ($SkipZCodeSwitch) {
    Write-Host '[4/6] 已指定 -SkipZCodeSwitch，跳过 ZCode 人设切换。'
} else {
    Write-Host '[4/6] 绑定 ZCode 人设为 zcode-agents-53（其余宿主保持不变）...'
    $statePath = Join-Path $apHome 'state.json'
    $zcodeArmed = $false
    if (Test-Path -LiteralPath $statePath) {
        try {
            $stateObj = Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($stateObj.armed -and $stateObj.armed.zcode) { $zcodeArmed = $true }
        } catch {}
    }
    if (-not $zcodeArmed) {
        Write-Host '      本机尚未接管 zcode，先执行 install zcode...'
        & $nodeExe $apEntry install zcode
        if ($LASTEXITCODE -ne 0) { throw "install zcode 失败 (exit=$LASTEXITCODE)" }
    }
    & $nodeExe $apEntry use zcode-agents-53 --for zcode
    if ($LASTEXITCODE -ne 0) { throw "切换 zcode 人设失败 (exit=$LASTEXITCODE)" }
}

# [5/6] 同步补丁至 ~/.agent-purge/patches 并幂等应用「防白屏端口探活 + Croli 宿主适配 + npm spawn 修复」
$dstPatches = Join-Path $apHome 'patches'
New-Item -ItemType Directory -Path $dstPatches -Force | Out-Null
Get-ChildItem -LiteralPath $srcPatches -File | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $dstPatches $_.Name) -Force
}

if ($SkipPatches) {
    Write-Host '[5/6] 已同步补丁至 ~/.agent-purge/patches，因指定 -SkipPatches 跳过执行。'
} else {
    $patchScript = Join-Path $dstPatches 'apply-patches.mjs'
    if (-not (Test-Path -LiteralPath $patchScript)) {
        throw "未找到补丁脚本：$patchScript"
    }
    Write-Host '[5/6] 应用「防白屏端口探活 + Croli 宿主适配」幂等补丁并自检...'
    & $nodeExe $patchScript --ap-dir $apDir
    if ($LASTEXITCODE -ne 0) { throw "源码补丁应用失败 (exit=$LASTEXITCODE)" }
}

# [6/6] 按需补齐桌面无黑框快捷方式
Write-Host '[6/6] 检查桌面静默启动快捷方式...'
$vbsPath = Join-Path $apHome 'launch-web.vbs'
$desktop = [Environment]::GetFolderPath('Desktop')
$lnkPath = Join-Path $desktop 'agent-purge.lnk'

if ($RecreateShortcut -or -not (Test-Path -LiteralPath $vbsPath)) {
    $vbsLines = @(
        'Set sh = CreateObject("WScript.Shell")',
        "sh.Run """"""$nodeExe"""" """"$apEntry"""" web --desktop"", 0, False"
    )
    Set-Content -LiteralPath $vbsPath -Value $vbsLines -Encoding Default
    Write-Host "      已生成启动脚本：$vbsPath"
} else {
    Write-Host "      保留现有启动脚本：$vbsPath"
}

if ($RecreateShortcut -or -not (Test-Path -LiteralPath $lnkPath)) {
    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut($lnkPath)
    $sc.TargetPath = "$env:SystemRoot\System32\wscript.exe"
    $sc.Arguments = "`"$vbsPath`""
    $sc.WorkingDirectory = $apHome
    if (Test-Path -LiteralPath $apIcon) { $sc.IconLocation = "$apIcon,0" }
    $sc.Description = 'agent-purge 提示词控制台'
    $sc.Save()
    Write-Host "      已创建桌面快捷方式：$lnkPath"
} else {
    Write-Host "      保留现有桌面快捷方式：$lnkPath"
}

Write-Host ''
Write-Host '================ 核验结果 ================'
& $nodeExe $apEntry detect | Select-String -Pattern '^(harness|croli|zcode|antigravity|workbuddy|dsh|opencode)\b'
Write-Host ''
& $nodeExe $apEntry status | Select-String -Pattern '^(persona|default|state|harness|croli|zcode|antigravity|workbuddy|dsh|opencode)\b'

$instFile = Join-Path $apHome 'web-instance.json'
if (Test-Path -LiteralPath $instFile) {
    Write-Host ''
    Write-Host '[提示] 检测到后台存在控制台实例登记（web-instance.json）。若窗口为导入前打开，请关闭后重新双击桌面 agent-purge 快捷方式以加载新补丁。'
}

Write-Host ''
Write-Host '全部安全增量导入与校验已完成。'
