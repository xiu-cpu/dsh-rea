# dsh-rea — DSH ↔ REA 桥接插件与 agent-purge 一体化套件

本仓库在完整保留 [Fanqi89/dsh-rea](https://github.com/Fanqi89/dsh-rea) 插件能力的基础上重构为统一仓库，同时维护两套工具链：

1. **DSH ↔ REA 桥接插件**（根目录 `package.json` / `dsh.plugin.json` / `cordis.patch.yml` 保持兼容，支持 `dsh plugin add` 直装）
2. **`agent-purge` v0.2.42 + 21 套人设 + 幂等补丁 + 23 个 ZCode 技能**（脱敏净化，克隆后可一键安全增量导入）

## 仓库结构

```text
dsh-rea/
├── package.json / dsh.plugin.json / cordis.patch.yml   # DSH-REA 插件核心清单（保持上游兼容）
├── docs/ / locale/                                     # REA 能力文档、配置指南与中英文本地化
├── scripts/
│   ├── setup-rea-tools.ps1                             # Windows REA 外部工具链一键安装
│   ├── setup-wsl-linux-toolchain.ps1 / linux-tools-setup.sh  # WSL 2 Linux 分析线
│   └── install-agent-purge.ps1                         # agent-purge + 人设 + 技能 + 补丁一键增量导入
├── agent-purge/
│   ├── README.md                                       # agent-purge 套件详细说明与人设清单
│   ├── src/                                            # agent-purge v0.2.42 离线源码（含 Croli 与探活补丁）
│   ├── personas/                                       # 21 套人设（neutral + 20 套自定义/多模型人设）
│   └── patches/                                        # 幂等补丁（防白屏端口探活 + Croli 适配 + npm EINVAL 修复）
├── zcode/
│   └── skills/                                         # 23 个标准 <技能名>/SKILL.md 目录
├── 一键安全导入配置.bat                                 # Windows 双击导入入口（调用 scripts/install-agent-purge.ps1）
├── README-upstream.md                                  # 上游 Fanqi89/dsh-rea 原始文档
└── CHANGELOG.md                                        # 版本变更记录
```

> 说明：`package.json` 通过 `files` 白名单仅打包插件自身清单与文档，因此新增 `agent-purge/` 与 `zcode/` 不影响 DSH 安装 `dsh-rea` 插件。

---

## 一、安装 DSH ↔ REA 桥接插件

前置条件：

1. DSH 版本 ≥ `0.2.0-rc.2`
2. REA 本体：`npm i -g rea-agents`（或 `npx -y rea-agents setup --skill --yes`）
3. Ghidra / JDK / WSL2 等外部依赖见 [docs/SETUP.md](docs/SETUP.md) 与 [docs/CAPABILITIES.md](docs/CAPABILITIES.md)

```powershell
# 从本仓库安装
dsh plugin --profile "$env:DSH_PROFILE" add github:xiu-cpu/dsh-rea

# 或从上游安装
dsh plugin --profile "$env:DSH_PROFILE" add github:Fanqi89/dsh-rea
```

原上游完整说明保留在 [README-upstream.md](README-upstream.md)。

---

## 二、一键导入 agent-purge + 人设 + 补丁 + ZCode 技能

前置条件：Windows 已安装 **Node.js 20+**。

```powershell
git clone https://github.com/xiu-cpu/dsh-rea.git
cd dsh-rea

# 安全增量导入（不覆盖已有 state.json / footprints.json / stash）
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-agent-purge.ps1

# 换机或强制用内置 v0.2.42 重装并重建桌面快捷方式
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-agent-purge.ps1 -Reinstall -RecreateShortcut
```

也可以直接双击根目录的 `一键安全导入配置.bat`。
之后如果执行了 `npm update -g agent-purge`，运行以下命令即可单独复打 Croli 适配、防白屏端口探活与 Windows `npm` 升级修复补丁：

```powershell
node "%USERPROFILE%\.agent-purge\patches\apply-patches.mjs"
```

人设清单、补丁细节与常用命令见 [agent-purge/README.md](agent-purge/README.md)。

---

## 上游与许可

- DSH-REA 上游仓库：<https://github.com/Fanqi89/dsh-rea>（原作者：Fanqi89，MIT 许可证，见 [LICENSE](LICENSE)）
- `agent-purge` 上游仓库：<https://github.com/ZiChuanLan/agent-purge>（MIT 许可证，见 [agent-purge/src/LICENSE](agent-purge/src/LICENSE)）
