# dsh-rea — REA ↔ DeepSeek Harness 桥接插件（Fork 镜像）

> **本仓库是 [Fanqi89/dsh-rea](https://github.com/Fanqi89/dsh-rea) 的 Fork。**
> 原项目版权归原作者所有，本项目按 **MIT 许可证**（见 [LICENSE](LICENSE)）再分发。
> 除本说明与 [README-upstream.md](README-upstream.md) 的改名外，代码与上游保持一致；新版本请以[上游仓库](https://github.com/Fanqi89/dsh-rea)为准。

## 这是什么

dsh-rea 负责把 [REA（Reverse Engineer Anything）](https://www.npmjs.com/package/rea-agents)逆向分析工具接入 [DeepSeek Harness](https://www.deepseek.com/)（DSH）。安装后 DSH 会多出一组 `mcp__rea__*` 工具，覆盖：

- 原生二进制（exe / dll / elf / macho）反编译与函数分析
- APK 类、方法级源码与资源解码
- .NET 程序集元数据与 CIL 指令
- JS / Electron 应用（含 ASAR）静态重建
- 打包文件（ZIP / APK / IPA / MSIX / DMG）清单与解包

## 安装

前置条件：

1. DSH 版本 ≥ 0.2.0-rc.2
2. REA 本体：`npm i -g rea-agents`（上游文档推荐用 `npx -y rea-agents setup --skill --yes` 一并装技能）
3. Ghidra / JDK 等外部依赖按上游 [docs/](docs) 配置

安装命令（任选其一作为来源）：

```powershell
# 上游仓库
dsh plugin --profile "$env:DSH_PROFILE" add github:Fanqi89/dsh-rea
# 或本 Fork
dsh plugin --profile "$env:DSH_PROFILE" add github:xiu-cpu/dsh-rea
```

更多细节（外部工具一键脚本、能力矩阵）见 [README-upstream.md](README-upstream.md) 与 [docs/](docs)。

## 上游与许可

- 上游仓库：<https://github.com/Fanqi89/dsh-rea>（原作者：Fanqi89）
- 原始说明文档：[README-upstream.md](README-upstream.md)
- 许可证：MIT（保留原版权声明即可自由使用、修改与再分发）
