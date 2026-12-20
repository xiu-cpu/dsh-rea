#!/usr/bin/env node
// 幂等补丁脚本：为全局安装的 agent-purge 补齐：
//   1. 防白屏端口探活（isInstanceAlive / portListening + 僵尸锁自动清理）
//   2. Croli 宿主完整适配
//   3. Windows Node 20.12+/22+/26 内置「npm 一键升级」spawn EINVAL 修复
// 可在任意 npm update -g agent-purge 升级后单独运行：
//   node "%USERPROFILE%\.agent-purge\patches\apply-patches.mjs"

import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArg(name) {
	const idx = process.argv.indexOf(name);
	if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
	const eq = process.argv.find((a) => a.startsWith(`${name}=`));
	return eq ? eq.slice(name.length + 1) : null;
}

function resolveAgentPurgeDir() {
	const explicit = parseArg("--ap-dir");
	if (explicit) return resolve(explicit);
	try {
		const prefix = execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["prefix", "-g"], {
			encoding: "utf8",
			shell: process.platform === "win32",
		}).trim();
		const dir = join(prefix, "node_modules", "agent-purge");
		if (existsSync(join(dir, "package.json"))) return dir;
	} catch {}
	const fallback = join(process.env.APPDATA || "", "npm", "node_modules", "agent-purge");
	if (existsSync(join(fallback, "package.json"))) return fallback;
	throw new Error("未找到全局 agent-purge 安装目录，请先安装 agent-purge 或传入 --ap-dir");
}

function patchTextFile(file, steps) {
	const before = readFileSync(file, "utf8");
	const eol = before.includes("\r\n") ? "\r\n" : "\n";
	let content = before.replace(/\r\n/g, "\n");
	let changed = 0;
	let skipped = 0;

	for (const step of steps) {
		if (step.already(content)) {
			skipped += 1;
			continue;
		}
		const next = step.apply(content);
		if (next === content) {
			throw new Error(`补丁定位失败 [${step.name}]：${file}（上游源码结构可能已变更）`);
		}
		content = next;
		changed += 1;
	}

	if (changed > 0) {
		writeFileSync(file, eol === "\r\n" ? content.replace(/\n/g, "\r\n") : content, "utf8");
	}
	return { changed, skipped };
}

function replaceOnce(src, target, replacement) {
	const idx = src.indexOf(target);
	if (idx < 0) return src;
	return src.slice(0, idx) + replacement + src.slice(idx + target.length);
}

function patchMatrixJson(file) {
	const raw = readFileSync(file, "utf8");
	const data = JSON.parse(raw);
	if (data.harnesses?.croli) return { changed: 0, skipped: 1 };
	data.harnesses.croli = {
		class: "config",
		override: false,
		purgeKind: "append",
		inject: true,
		hotSwitch: false,
		patch: false,
		launcher: "Croli（只读 %APPDATA%\\Croli\\croli.db 的 folder 表，向各项目目录写入 AGENTS.md 托管块）",
		defaultSystemChars: null,
		purgedSystemChars: null,
		modes: ["append"],
		modesNote: "Croli 是 ACP 聚合桌面端，无单一全局 prompt 文件；install 遍历 croli.db 的 folder 表向各项目写入 AGENTS.md 托管块，按原字节 stash 可逆",
		replaceScope: "append",
	};
	writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
	return { changed: 1, skipped: 0 };
}

function copyCroliIcon(apDir) {
	const dst = join(apDir, "web", "assets", "croli.ico");
	const candidates = [
		join(__dirname, "croli.ico"),
		join(process.env.LOCALAPPDATA || "", "Programs", "Croli", "resources", "icons", "icon.ico"),
	];
	const src = candidates.find((p) => p && existsSync(p));
	if (!src) return { status: "missing-icon" };
	copyFileSync(src, dst);
	return { status: "copied", src, dst };
}

async function runSelfTest(apDir) {
	const checkFiles = [
		"lib/web-instance.mjs",
		"lib/croli.mjs",
		"lib/paths.mjs",
		"lib/detect.mjs",
		"lib/persist.mjs",
		"lib/caps.mjs",
		"backends/index.mjs",
		"bin/agent-purge.mjs",
		"web/app.js",
		"web/model.mjs",
		"web/server.mjs",
	];
	for (const rel of checkFiles) {
		execFileSync(process.execPath, ["--check", join(apDir, rel)], { stdio: "pipe" });
	}
	JSON.parse(readFileSync(join(apDir, "matrix.json"), "utf8"));

	const mod = await import(pathToFileURL(join(apDir, "lib", "web-instance.mjs")).href);
	const srv = createServer();
	await new Promise((r) => srv.listen(0, "127.0.0.1", r));
	const { port } = srv.address();
	const realAlive = await mod.isInstanceAlive({ pid: process.pid, port });
	const zombieAlive = await mod.isInstanceAlive({ pid: process.pid, port: 59999 });
	await new Promise((r) => srv.close(r));
	if (!realAlive || zombieAlive) {
		throw new Error(`端口探活自检失败：realAlive=${realAlive}, zombieAlive=${zombieAlive}`);
	}
	return { checkedFiles: checkFiles.length, realAlive, zombieAlive };
}

async function main() {
	const apDir = resolveAgentPurgeDir();
	console.log(`[patch] 目标目录: ${apDir}`);

	// 1. 写入 lib/croli.mjs 与 web/assets/croli.ico
	const croliSrc = join(__dirname, "croli.mjs");
	if (!existsSync(croliSrc)) throw new Error(`缺少补丁源文件: ${croliSrc}`);
	copyFileSync(croliSrc, join(apDir, "lib", "croli.mjs"));
	const iconRes = copyCroliIcon(apDir);
	console.log(`[patch] lib/croli.mjs 已同步；图标状态: ${iconRes.status}`);

	const report = {};

	// 2. lib/web-instance.mjs（端口探活）
	report["lib/web-instance.mjs"] = patchTextFile(join(apDir, "lib", "web-instance.mjs"), [
		{
			name: "import createConnection",
			already: (s) => s.includes('from "node:net"'),
			apply: (s) =>
				replaceOnce(
					s,
					'import { closeSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";\nimport { join } from "node:path";',
					'import { closeSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";\nimport { createConnection } from "node:net";\nimport { join } from "node:path";',
				),
		},
		{
			name: "export portListening & isInstanceAlive",
			already: (s) => s.includes("export async function isInstanceAlive("),
			apply: (s) =>
				replaceOnce(
					s,
					'export function processAlive(pid) {\n\tif (!Number.isInteger(pid) || pid <= 0) return false;\n\ttry {\n\t\tprocess.kill(pid, 0);\n\t\treturn true;\n\t} catch (error) {\n\t\treturn error.code === "EPERM";\n\t}\n}',
					'export function processAlive(pid) {\n\tif (!Number.isInteger(pid) || pid <= 0) return false;\n\ttry {\n\t\tprocess.kill(pid, 0);\n\t\treturn true;\n\t} catch (error) {\n\t\treturn error.code === "EPERM";\n\t}\n}\n\n/** 轻量 TCP 端口探活：直连 127.0.0.1:<port>，毫秒级返回，不触发慢接口 /api/state。 */\nexport function portListening(port, timeoutMs = 300) {\n\tif (!Number.isInteger(port) || port <= 0 || port > 65535) return Promise.resolve(false);\n\treturn new Promise((resolve) => {\n\t\tlet settled = false;\n\t\tconst finish = (ok) => {\n\t\t\tif (settled) return;\n\t\t\tsettled = true;\n\t\t\ttry { socket.destroy(); } catch {}\n\t\t\tresolve(ok);\n\t\t};\n\t\tconst socket = createConnection({ host: "127.0.0.1", port });\n\t\tsocket.setTimeout(timeoutMs);\n\t\tsocket.once("connect", () => finish(true));\n\t\tsocket.once("timeout", () => finish(false));\n\t\tsocket.once("error", () => finish(false));\n\t});\n}\n\n/** 只有 PID 存活且端口确实在监听才算实例真活着，防止重启后 PID 被复用造成僵尸锁。 */\nexport async function isInstanceAlive(record, timeoutMs = 300) {\n\tif (!record || typeof record !== "object") return false;\n\tif (!processAlive(record.pid)) return false;\n\treturn await portListening(record.port, timeoutMs);\n}',
				),
		},
	]);

	// 3. bin/agent-purge.mjs（异步 liveInstance + 僵尸锁清理）
	report["bin/agent-purge.mjs"] = patchTextFile(join(apDir, "bin", "agent-purge.mjs"), [
		{
			name: "import isInstanceAlive",
			already: (s) => s.includes("isInstanceAlive") && s.includes("../lib/web-instance.mjs"),
			apply: (s) =>
				replaceOnce(
					s,
					'import { processAlive, readInstance, registerInstance, releaseInstance, updateWindow, windowAliveIn } from "../lib/web-instance.mjs";',
					'import { isInstanceAlive, processAlive, readInstance, registerInstance, releaseInstance, updateWindow, windowAliveIn } from "../lib/web-instance.mjs";',
				),
		},
		{
			name: "--serve zombie lock cleanup",
			already: (s) => s.includes("let claim = registerInstance(DATA, port);"),
			apply: (s) =>
				replaceOnce(
					s,
					"\tconst claim = registerInstance(DATA, port);\n\tif (!claim.ok) {",
					"\tlet claim = registerInstance(DATA, port);\n\tif (!claim.ok && claim.existing && !(await isInstanceAlive(claim.existing))) {\n\t\treleaseInstance(DATA, claim.existing.pid);\n\t\tclaim = registerInstance(DATA, port);\n\t}\n\tif (!claim.ok) {",
				),
		},
		{
			name: "async liveInstance",
			already: (s) => s.includes("async function liveInstance(home = DATA)"),
			apply: (s) =>
				replaceOnce(
					s,
					"function liveInstance(home = DATA) {\n\tconst record = readInstance(home);\n\tif (!record) return null;\n\tif (!processAlive(record.pid)) { releaseInstance(home, record.pid); return null; }\n\treturn record;\n}",
					"async function liveInstance(home = DATA) {\n\tconst record = readInstance(home);\n\tif (!record) return null;\n\tif (!(await isInstanceAlive(record))) { releaseInstance(home, record.pid); return null; }\n\treturn record;\n}",
				),
		},
		{
			name: "await liveInstance in waitForInstanceWindow",
			already: (s) => s.includes("const record = await liveInstance(home);"),
			apply: (s) =>
				replaceOnce(
					s,
					"\twhile (Date.now() < deadline) {\n\t\tconst record = liveInstance(home);\n\t\tif (!record) return null;\n\t\tif (Number.isInteger(record.windowPid) && record.windowPid > 0) return record;\n\t\tawait new Promise(resolve => setTimeout(resolve, 150));\n\t}\n\treturn liveInstance(home);",
					"\twhile (Date.now() < deadline) {\n\t\tconst record = await liveInstance(home);\n\t\tif (!record) return null;\n\t\tif (Number.isInteger(record.windowPid) && record.windowPid > 0) return record;\n\t\tawait new Promise(resolve => setTimeout(resolve, 150));\n\t}\n\treturn await liveInstance(home);",
				),
		},
		{
			name: "await liveInstance in webCmd",
			already: (s) => s.includes("const running = await liveInstance();"),
			apply: (s) => replaceOnce(s, "\tconst running = liveInstance();", "\tconst running = await liveInstance();"),
		},
		{
			name: "webCmd zombie lock cleanup",
			already: (s) => s.includes("let claim = registerInstance(DATA, activePort);"),
			apply: (s) =>
				replaceOnce(
					s,
					"\tconst claim = registerInstance(DATA, activePort);\n\tif (!claim.ok) {",
					"\tlet claim = registerInstance(DATA, activePort);\n\tif (!claim.ok && claim.existing && !(await isInstanceAlive(claim.existing))) {\n\t\treleaseInstance(DATA, claim.existing.pid);\n\t\tclaim = registerInstance(DATA, activePort);\n\t}\n\tif (!claim.ok) {",
				),
		},
	]);

	// 4. lib/paths.mjs
	report["lib/paths.mjs"] = patchTextFile(join(apDir, "lib", "paths.mjs"), [
		{
			name: "croli configHome",
			already: (s) => /^\s*croli\s*:/m.test(s),
			apply: (s) =>
				replaceOnce(
					s,
					'\t\tkiro: env.KIRO_HOME || join(home, ".kiro"),\n\t};',
					'\t\tkiro: env.KIRO_HOME || join(home, ".kiro"),\n\t\tcroli: env.CROLI_HOME || (process.platform === "win32" ? join(env.APPDATA || join(home, "AppData", "Roaming"), "Croli") : join(home, ".config", "Croli")),\n\t};',
				),
		},
	]);

	// 5. lib/detect.mjs
	report["lib/detect.mjs"] = patchTextFile(join(apDir, "lib", "detect.mjs"), [
		{
			name: "croli harnessSpecs",
			already: (s) => /^\s*croli\s*:/m.test(s),
			apply: (s) =>
				replaceOnce(
					s,
					'\t\t\tapps: { names: ["Antigravity"], exe: ["Antigravity.exe"], folder: ["antigravity"] },\n\t\t},\n\t};',
					'\t\t\tapps: { names: ["Antigravity"], exe: ["Antigravity.exe"], folder: ["antigravity"] },\n\t\t},\n\t\tcroli: {\n\t\t\tbins: [],\n\t\t\thomes: [["CROLI_HOME", "AppData/Roaming/Croli"]],\n\t\t\tversion: null,\n\t\t\tmarker: "croli.db",\n\t\t\tapps: { names: ["Croli"], exe: ["Croli.exe"], folder: ["Croli", "croli"] },\n\t\t},\n\t};',
				),
		},
	]);

	// 6. lib/persist.mjs
	report["lib/persist.mjs"] = patchTextFile(join(apDir, "lib", "persist.mjs"), [
		{
			name: "import croli",
			already: (s) => s.includes('from "./croli.mjs"'),
			apply: (s) =>
				replaceOnce(
					s,
					'import { antigravityAgentsFile, installAntigravity, probeAntigravity, uninstallAntigravity } from "./antigravity.mjs";',
					'import { antigravityAgentsFile, installAntigravity, probeAntigravity, uninstallAntigravity } from "./antigravity.mjs";\nimport { croliAgentsFile, installCroli, probeCroli, uninstallCroli } from "./croli.mjs";',
				),
		},
		{
			name: "register croli target",
			already: (s) => /^\s*croli\s*:\s*\{/m.test(s),
			apply: (s) =>
				replaceOnce(
					s,
					"\t\tuninstall: ({ root } = {}) => uninstallAntigravity(root),\n\t},\n};",
					'\t\tuninstall: ({ root } = {}) => uninstallAntigravity(root),\n\t},\n\tcroli: {\n\t\tfile: () => croliAgentsFile(),\n\t\tkind: "custom",\n\t\tlayer: "sys",\n\t\tnote: "遍历 croli.db 的 folder 表，写入各项目目录 AGENTS.md 托管块；按原字节 stash 可逆",\n\t\tprobe: () => probeCroli(),\n\t\tinstall: ({ root, active, mode = "replace" } = {}) => {\n\t\t\tconst personaText = active && existsSync(active) ? readFileSync(active, "utf8") : "";\n\t\t\treturn installCroli(root, { personaText, mode });\n\t\t},\n\t\tuninstall: ({ root } = {}) => uninstallCroli(root),\n\t},\n};',
				),
		},
	]);

	// 7. lib/caps.mjs
	report["lib/caps.mjs"] = patchTextFile(join(apDir, "lib", "caps.mjs"), [
		{
			name: "NOT_LIVE_TESTED",
			already: (s) => /const NOT_LIVE_TESTED = new Set\([^)]*"croli"/.test(s),
			apply: (s) =>
				replaceOnce(
					s,
					'const NOT_LIVE_TESTED = new Set(["claude", "zcode"]);',
					'const NOT_LIVE_TESTED = new Set(["claude", "zcode", "croli"]);',
				),
		},
		{
			name: "LAUNCH_WHY",
			already: (s) => /const LAUNCH_WHY = \{[\s\S]*?croli\s*:/.test(s),
			apply: (s) =>
				replaceOnce(
					s,
					'\tzcode: "zcode 的后端只给人工配方（CLI 拿不到 customSystemPrompt），点名启动不注入",\n};',
					'\tzcode: "zcode 的后端只给人工配方（CLI 拿不到 customSystemPrompt），点名启动不注入",\n\tcroli: "Croli 是 ACP 聚合桌面端，没有命令行注入参数；请走常驻 install 通道写入各项目 AGENTS.md",\n};',
				),
		},
		{
			name: "DESKTOP_FIRST",
			already: (s) => /const DESKTOP_FIRST = new Set\([^)]*"croli"/.test(s),
			apply: (s) =>
				replaceOnce(
					s,
					'const DESKTOP_FIRST = new Set(["zcode", "antigravity", "workbuddy", "workbuddy-ai", "pi-desktop"]);',
					'const DESKTOP_FIRST = new Set(["zcode", "antigravity", "workbuddy", "workbuddy-ai", "pi-desktop", "croli"]);',
				),
		},
		{
			name: "NOT_HOT",
			already: (s) => /const NOT_HOT = \{[\s\S]*?croli\s*:/.test(s),
			apply: (s) =>
				replaceOnce(
					s,
					'\tantigravity: "全局 AGENTS.md 只在会话启动时读；改了要新会话（<identity> 段仍在，靠规则段压住）",\n};',
					'\tantigravity: "全局 AGENTS.md 只在会话启动时读；改了要新会话（<identity> 段仍在，靠规则段压住）",\n\tcroli: "项目级 AGENTS.md 在会话启动时由底层 ACP agent 读取；切换人设后需新开会话",\n};',
				),
		},
	]);

	// 8. backends/index.mjs
	report["backends/index.mjs"] = patchTextFile(join(apDir, "backends", "index.mjs"), [
		{
			name: "croli manual backend",
			already: (s) => /^\s*croli\s*:\s*\(\)\s*=>/m.test(s),
			apply: (s) =>
				replaceOnce(
					s,
					'\t\t\t"归零配方: 等长替换 resources/glm/zcode.cjs 里的 IJs（42 字），但 cli_prefix 段仍留 42 字。",\n\t\t],\n\t}),',
					'\t\t\t"归零配方: 等长替换 resources/glm/zcode.cjs 里的 IJs（42 字），但 cli_prefix 段仍留 42 字。",\n\t\t],\n\t}),\n\n\tcroli: () => ({\n\t\tmanual: [\n\t\t\t"Croli 是 ACP 聚合桌面端，没有独立的命令行 system prompt 启动参数。",\n\t\t\t"请使用常驻安装通道（agent-purge install croli），自动读取 %APPDATA%\\\\Croli\\\\croli.db 的 folder 表并将托管块写入各项目目录的 AGENTS.md。",\n\t\t],\n\t}),',
				),
		},
	]);

	// 9. matrix.json
	report["matrix.json"] = patchMatrixJson(join(apDir, "matrix.json"));

	// 10. web/app.js
	report["web/app.js"] = patchTextFile(join(apDir, "web", "app.js"), [
		{
			name: "HARNESS_ICON_FILES croli",
			already: (s) => s.includes("croli: 'croli.ico'") || s.includes('croli: "croli.ico"'),
			apply: (s) => replaceOnce(s, "antigravity: 'antigravity.png',", "antigravity: 'antigravity.png', croli: 'croli.ico',"),
		},
	]);

	// 11. web/model.mjs
	report["web/model.mjs"] = patchTextFile(join(apDir, "web", "model.mjs"), [
		{
			name: "HARNESS_TITLES croli",
			already: (s) => s.includes("'croli': 'Croli'") || s.includes("croli: 'Croli'"),
			apply: (s) => replaceOnce(s, "\t'zcode': 'ZCode',", "\t'zcode': 'ZCode',\n\t'croli': 'Croli',"),
		},
		{
			name: "PURGE_EFFECTS_ZH croli",
			already: (s) => s.includes("只读 croli.db 的 folder 表"),
			apply: (s) =>
				replaceOnce(
					s,
					"\tzcode: {\n\t\tchannelType: 'config',\n\t\ttypeLabel: '配置接管',\n\t\tsafetyLevel: 'safe',\n\t\titems: [\n\t\t\t'接管 ~/.zcode/AGENTS.md 全局指令',\n\t\t\t'原字节快照，随时还原',\n\t\t],\n\t},",
					"\tzcode: {\n\t\tchannelType: 'config',\n\t\ttypeLabel: '配置接管',\n\t\tsafetyLevel: 'safe',\n\t\titems: [\n\t\t\t'接管 ~/.zcode/AGENTS.md 全局指令',\n\t\t\t'原字节快照，随时还原',\n\t\t],\n\t},\n\tcroli: {\n\t\tchannelType: 'config',\n\t\ttypeLabel: '配置接管',\n\t\tsafetyLevel: 'safe',\n\t\titems: [\n\t\t\t'只读 croli.db 的 folder 表，遍历所有项目目录写入 AGENTS.md 托管块',\n\t\t\t'写入前保存原字节快照，关闭时逐个还原',\n\t\t\t'新开项目后重新启用一次即可同步补写',\n\t\t],\n\t},",
				),
		},
		{
			name: "PURGE_EFFECTS_EN croli",
			already: (s) => s.includes("Reads folder table in croli.db"),
			apply: (s) =>
				replaceOnce(
					s,
					"\tzcode: {\n\t\tchannelType: 'config',\n\t\ttypeLabel: 'Config',\n\t\tsafetyLevel: 'safe',\n\t\titems: [\n\t\t\t'Manages global instructions in ~/.zcode/AGENTS.md',\n\t\t\t'Byte-level snapshot for clean restoration anytime',\n\t\t],\n\t},",
					"\tzcode: {\n\t\tchannelType: 'config',\n\t\ttypeLabel: 'Config',\n\t\tsafetyLevel: 'safe',\n\t\titems: [\n\t\t\t'Manages global instructions in ~/.zcode/AGENTS.md',\n\t\t\t'Byte-level snapshot for clean restoration anytime',\n\t\t],\n\t},\n\tcroli: {\n\t\tchannelType: 'config',\n\t\ttypeLabel: 'Config',\n\t\tsafetyLevel: 'safe',\n\t\titems: [\n\t\t\t'Reads folder table in croli.db (read-only) and writes managed AGENTS.md blocks across project folders',\n\t\t\t'Saves byte-level snapshots before editing; restores cleanly when disabled',\n\t\t\t'Re-apply after adding new folders in Croli',\n\t\t],\n\t},",
				),
		},
	]);

	// 12. web/server.mjs（含 npm 一键升级 spawn EINVAL 修复）
	report["web/server.mjs"] = patchTextFile(join(apDir, "web", "server.mjs"), [
		{
			name: "import isInstanceAlive & releaseInstance",
			already: (s) => s.includes("isInstanceAlive") && s.includes("../lib/web-instance.mjs"),
			apply: (s) =>
				replaceOnce(
					s,
					'import { registerInstance, windowAliveIn } from "../lib/web-instance.mjs";',
					'import { isInstanceAlive, registerInstance, releaseInstance, windowAliveIn } from "../lib/web-instance.mjs";',
				),
		},
		{
			name: "LAYER croli",
			already: (s) => /const LAYER = \{[\s\S]*?croli\s*:\s*"sys"/.test(s),
			apply: (s) => replaceOnce(s, '\tzcode: "sys",\n};', '\tzcode: "sys",\n\tcroli: "sys",\n};'),
		},
		{
			name: "fix Windows npm.cmd spawn EINVAL",
			already: (s) => s.includes('execFile(npmCmd, args, { timeout: 120000, windowsHide: true, shell: process.platform === "win32" }'),
			apply: (s) =>
				replaceOnce(
					s,
					"execFile(npmCmd, args, { timeout: 120000, windowsHide: true },",
					'execFile(npmCmd, args, { timeout: 120000, windowsHide: true, shell: process.platform === "win32" },',
				),
		},
		{
			name: "--serve zombie lock cleanup",
			already: (s) => s.includes("let claim = registerInstance(dataHome(), servePort);"),
			apply: (s) =>
				replaceOnce(
					s,
					"\tconst claim = registerInstance(dataHome(), servePort);\n\tif (!claim.ok) {",
					"\tlet claim = registerInstance(dataHome(), servePort);\n\tif (!claim.ok && claim.existing && !(await isInstanceAlive(claim.existing))) {\n\t\treleaseInstance(dataHome(), claim.existing.pid);\n\t\tclaim = registerInstance(dataHome(), servePort);\n\t}\n\tif (!claim.ok) {",
				),
		},
	]);

	const test = await runSelfTest(apDir);
	const totalChanged = Object.values(report).reduce((sum, r) => sum + r.changed, 0);
	const totalSkipped = Object.values(report).reduce((sum, r) => sum + r.skipped, 0);
	console.log(`[patch] 完成：写入 ${totalChanged} 处变更，跳过 ${totalSkipped} 处已存在补丁。`);
	console.log(`[patch] 校验通过：${test.checkedFiles} 个 JS/MJS + matrix.json；探活自测 realAlive=${test.realAlive}, zombieAlive=${test.zombieAlive}`);
}

main().catch((err) => {
	console.error(`[patch] 失败: ${err.message}`);
	process.exit(1);
});
