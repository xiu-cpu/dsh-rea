// Croli（ACP 聚合桌面端）：没有单一全局 prompt 文件，靠遍历 croli.db 的 folder 表，
// 将托管块写入各项目目录的 AGENTS.md；写入前按原字节 stash 备份，卸载时逐个还原。
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dataHome } from "./home.mjs";
import { readStash, stripBlock, writeStash } from "./persist.mjs";
import { userHome } from "./paths.mjs";

const TARGETS_FILE = "croli-targets.json";

export function croliConfigDir() {
	if (process.env.CROLI_HOME?.trim()) return resolve(process.env.CROLI_HOME.trim());
	if (process.platform === "win32") {
		const roaming = process.env.APPDATA || join(userHome(), "AppData", "Roaming");
		return join(roaming, "Croli");
	}
	return join(userHome(), ".config", "Croli");
}

function croliDbPath() {
	return join(croliConfigDir(), "croli.db");
}

function targetsPath(root = dataHome()) {
	return join(root, TARGETS_FILE);
}

function readRecordedTargets(root = dataHome()) {
	try {
		const list = JSON.parse(readFileSync(targetsPath(root), "utf8"));
		return Array.isArray(list) ? list.filter((p) => typeof p === "string" && p.trim()) : [];
	} catch {
		return [];
	}
}

function writeRecordedTargets(root, files) {
	mkdirSync(root, { recursive: true });
	writeFileSync(targetsPath(root), `${JSON.stringify(files, null, 2)}\n`, "utf8");
}

function clearRecordedTargets(root = dataHome()) {
	rmSync(targetsPath(root), { force: true });
}

/** 只读查询 %APPDATA%\Croli\croli.db 的 folder 表，返回所有有效项目目录。 */
export function croliFolders() {
	const dbFile = croliDbPath();
	if (!existsSync(dbFile)) return [];
	let db = null;
	try {
		db = new DatabaseSync(dbFile, { readOnly: true });
		const rows = db
			.prepare("SELECT path FROM folder WHERE deleted_at IS NULL AND path IS NOT NULL ORDER BY sort_order ASC, id ASC")
			.all();
		const seen = new Set();
		const dirs = [];
		for (const row of rows) {
			const raw = String(row?.path ?? "").trim();
			if (!raw) continue;
			const full = resolve(raw);
			const key = process.platform === "win32" ? full.toLowerCase() : full;
			if (seen.has(key)) continue;
			if (!existsSync(full)) continue;
			seen.add(key);
			dirs.push(full);
		}
		return dirs;
	} catch {
		return [];
	} finally {
		try { db?.close(); } catch {}
	}
}

/** 主落点路径（展示在 UI 卡片上）：取第一个 Croli 项目目录的 AGENTS.md。 */
export function croliAgentsFile() {
	const folders = croliFolders();
	if (folders.length > 0) return join(folders[0], "AGENTS.md");
	return join(croliConfigDir(), "AGENTS.md");
}

function composeAgentsBlock(old, body) {
	const stripped = stripBlock(old ?? "");
	const block = `# >>> agent-purge\n${body}\n# <<< agent-purge`;
	return `${stripped.replace(/\s*$/, "")}${stripped.trim() ? "\n\n" : ""}${block}\n`;
}

function writeOneAgents(root, file, body) {
	const old = existsSync(file) ? readFileSync(file, "utf8") : null;
	const next = composeAgentsBlock(old, body);
	const prior = readStash(file, root);
	writeStash(file, { file, before: prior ? prior.before : old, after: next }, root);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, next, "utf8");
	return file;
}

function removeOneAgents(root, file) {
	if (!existsSync(file)) return { file, action: "already-gone" };
	const current = readFileSync(file, "utf8");
	const stash = readStash(file, root);
	if (stash && current === stash.after) {
		if (stash.before == null) rmSync(file, { force: true });
		else writeFileSync(file, stash.before, "utf8");
		return { file, action: stash.before == null ? "deleted-file" : "restored-file" };
	}
	const stripped = stripBlock(current);
	if (stripped === current) return { file, action: "skipped-foreign" };
	if (!stripped.trim()) rmSync(file, { force: true });
	else writeFileSync(file, stripped.replace(/\s*$/, "\n"), "utf8");
	return { file, action: stripped.trim() ? "removed-block" : "deleted-empty-file" };
}

function mergeUniquePaths(listA, listB) {
	const seen = new Set();
	const out = [];
	for (const p of [...listA, ...listB]) {
		const full = resolve(p);
		const key = process.platform === "win32" ? full.toLowerCase() : full;
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(full);
	}
	return out;
}

export function installCroli(root = dataHome(), { personaText, mode = "replace" } = {}) {
	if (mode === "off") return uninstallCroli(root);
	const body = String(personaText ?? "").trim();
	if (!body) throw new Error("Croli 人设正文为空，拒绝写入");
	const folders = croliFolders();
	if (folders.length === 0) {
		throw new Error("未在 Croli 数据库（croli.db）的 folder 表中找到任何有效项目目录");
	}
	const files = folders.map((dir) => writeOneAgents(root, join(dir, "AGENTS.md"), body));
	const allRecorded = mergeUniquePaths(readRecordedTargets(root), files);
	writeRecordedTargets(root, allRecorded);
	return {
		status: "installed",
		file: files[0],
		files,
		count: files.length,
		action: "custom",
		mode,
		chars: body.length,
	};
}

export function uninstallCroli(root = dataHome()) {
	const currentFiles = croliFolders().map((dir) => join(dir, "AGENTS.md"));
	const recorded = readRecordedTargets(root);
	const allFiles = mergeUniquePaths(recorded, currentFiles);
	const restored = allFiles.map((file) => removeOneAgents(root, file));
	clearRecordedTargets(root);
	return {
		status: "uninstalled",
		file: allFiles[0] ?? croliAgentsFile(),
		files: allFiles,
		action: "custom",
		restored,
	};
}

export function probeCroli(root = dataHome()) {
	const candidates = mergeUniquePaths(
		readRecordedTargets(root),
		croliFolders().map((dir) => join(dir, "AGENTS.md")),
	);
	return candidates.some((file) => {
		if (!existsSync(file)) return false;
		try {
			const text = readFileSync(file, "utf8");
			return stripBlock(text) !== text;
		} catch {
			return false;
		}
	});
}
