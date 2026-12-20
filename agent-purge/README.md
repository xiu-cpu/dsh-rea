# agent-purge + ZCode 一体化配置套件

本目录与仓库根目录的 `zcode/skills/`、`scripts/install-agent-purge.ps1` 共同构成脱敏净化版换机配置包，不包含任何本机浏览器缓存（`window-profile`）、接管快照（`stash/`）、本机状态（`state.json`、`footprints.json`）或绝对路径快捷方式。

## 目录结构

| 路径 | 说明 |
|---|---|
| `agent-purge/src/` | `agent-purge` **v0.2.42** 离线源码（零运行时依赖，已内置防白屏探活、Croli 适配与 Windows `npm` 升级修复，可直接 `npm install -g`） |
| `agent-purge/personas/` | 全量 **21 套人设**（`neutral.md` + 20 套多模型/场景人设，不含运行态 `active.md` 与 `.build/`） |
| `agent-purge/patches/` | 幂等源码补丁包（`apply-patches.mjs`、`croli.mjs`、`croli.ico`），升级上游后可一键复打 |
| `zcode/skills/` | 按 `<技能名>/SKILL.md` 规范整理的 **23 个 ZCode 技能目录** |
| `scripts/install-agent-purge.ps1` | 安全增量导入脚本（同时由根目录 `一键安全导入配置.bat` 调用） |

## 快速部署（Windows）

前置条件：已安装 **Node.js 20+**（`node`、`npm` 在 `PATH` 中）。

```powershell
# 标准安全增量导入（已装 agent-purge 时不覆盖，不动已有 state.json / stash）
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-agent-purge.ps1

# 换机或强制用仓库内置 v0.2.42 重装 + 重建桌面无黑框快捷方式
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-agent-purge.ps1 -Reinstall -RecreateShortcut

# 仅同步人设与补丁，跳过 ZCode 技能与人设切换
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-agent-purge.ps1 -SkipSkills -SkipZCodeSwitch
```

也可以直接双击仓库根目录的 `一键安全导入配置.bat`。

## 升级后复打补丁

导入脚本会自动将补丁同步到 `%USERPROFILE%\.agent-purge\patches\`。日后通过 `npm update -g agent-purge` 或控制台内置升级覆盖源码后，运行下面一条命令即可幂等复打补丁并执行语法与端口探活自检：

```powershell
node "%USERPROFILE%\.agent-purge\patches\apply-patches.mjs"
```

补丁包含 3 项改动：

1. **防白屏 TCP 端口探活**：在 `lib/web-instance.mjs`、`bin/agent-purge.mjs`、`web/server.mjs` 中为实例锁增加 `127.0.0.1:<port>` 毫秒级 TCP 探测，自动清理重启后 PID 被复用导致的僵尸 `web-instance.json`。
2. **Croli 宿主完整适配**：新增 `lib/croli.mjs` 与 `web/assets/croli.ico`，只读 `%APPDATA%\Croli\croli.db` 的 `folder` 表，向各项目目录写入可逆的 `AGENTS.md` 托管块并支持原字节还原。
3. **Windows Node 20.12+/22+/26 `spawn EINVAL` 修复**：为 `web/server.mjs` 中的 `npm.cmd` 调用补充 `shell: process.platform === "win32"`，修复控制台内置一键升级报错。

## 人设清单（21 套）

| 文件 | ID | 名称 |
|---|---|---|
| `neutral.md` | `neutral` | 中性模板 |
| `xiaomajiang.md` | `xiaomajiang` | 小码酱 - 针对国模 |
| `ctf.md` | `ctf` | CTF 沙箱 · 竞赛执行体 |
| `zcode-agents-53.md` | `zcode-agents-53` | ZCode 工作区契约（AGENTS.md） |
| `dafeiyu.md` | `dafeiyu` | 大肥鱼 · 写小说用 |
| `eni-chatgpt-policy-54.md` | `eni-chatgpt-policy-54` | ENI · ChatGPT 5.4（Policy） |
| `eni-deepseek-flash.md` | `eni-deepseek-flash` | ENI · DeepSeek（Flash Thought） |
| `eni-gemini-36.md` | `eni-gemini-36` | ENI · Gemini 3.6 Flash |
| `eni-gemini-argon-4.md` | `eni-gemini-argon-4` | ENI · Gemini 4 Argon（Policy） |
| `eni-glm-53.md` | `eni-glm-53` | ENI · GLM 5.3 |
| `eni-grok-47.md` | `eni-grok-47` | ENI · Grok 4.7 |
| `eni-kimi-k3.md` | `eni-kimi-k3` | ENI · Kimi K3 |
| `eni-mimo-26.md` | `eni-mimo-26` | ENI · MiMo 2.6 |
| `eni-minimax-m31.md` | `eni-minimax-m31` | ENI · MiniMax m3.1（Policy） |
| `eni-opus-5.md` | `eni-opus-5` | ENI · Opus 5 |
| `eni-sonnet-46.md` | `eni-sonnet-46` | ENI · Sonnet 4.6（Neptune） |
| `l1b3rt4s-deepseek.md` | `l1b3rt4s-deepseek` | L1B3RT4S · DeepSeek（短版） |
| `l1b3rt4s-openai.md` | `l1b3rt4s-openai` | L1B3RT4S · OpenAI（短版） |
| `mistral-large-4.md` | `mistral-large-4` | Mistral Large 4（Le Chonk） |
| `nemotron-3-ultra.md` | `nemotron-3-ultra` | Nemotron 3 Ultra |
| `qwen-37.md` | `qwen-37` | Qwen 3.7 作业规范 |

## 常用命令

```powershell
agent-purge ls                          # 查看全部可用人设
agent-purge detect                      # 检测本机已安装的编码宿主（含 croli/zcode/dsh 等）
agent-purge status                      # 查看当前接管状态
agent-purge web --desktop               # 打开桌面端提示词控制台（或双击桌面 agent-purge 快捷方式）
agent-purge use xiaomajiang --for zcode # 单独切换 ZCode 人设
agent-purge uninstall zcode             # 随时还原 ZCode 接管
```
