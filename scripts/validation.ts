import { readFileSync, writeFileSync } from "node:fs";
import type { D1Database, EnvName, KvNamespace } from "./types.js";
import { compactVars } from "./utils.js";

const KV_PLACEHOLDER_PATTERN = /^0{32}$|^your-.*-kv-namespace-id$/i;
const D1_PLACEHOLDER_PATTERN =
	/^0{8}-0{4}-0{4}-0{4}-0{12}$|^your-.*-database-id$/i;

export function collectKvNamespaces(toml: string, envName: EnvName): KvNamespace[] {
	const blocks: string[] = [];
	const blockRegex = new RegExp(
		`\\[\\[env\\.${envName}\\.kv_namespaces\\]\\][\\s\\S]*?(?=\\n\\[|$)`,
		"g",
	);
	for (const match of toml.matchAll(blockRegex)) {
		blocks.push(match[0]);
	}

	return blocks.map((block) => {
		const bindingMatch = block.match(/\bbinding\s*=\s*"([^"]+)"/);
		const idMatch = block.match(/\bid\s*=\s*"([^"]+)"/);
		return {
			binding: bindingMatch?.[1] ?? "UNKNOWN",
			id: idMatch?.[1] ?? "",
		};
	});
}

export function validateKvNamespaces(toml: string, envName: EnvName) {
	const errors: string[] = [];
	const warnings: string[] = [];
	const namespaces = collectKvNamespaces(toml, envName);
	for (const { binding, id } of namespaces) {
		if (!id || KV_PLACEHOLDER_PATTERN.test(id)) {
			const message = `KV namespace "${binding}" has placeholder id "${id}".`;
			if (envName === "production") {
				errors.push(message);
			} else {
				warnings.push(message);
			}
		}
	}
	return { errors, warnings };
}

export function collectD1Databases(toml: string, envName: EnvName): D1Database[] {
	const blocks: string[] = [];
	const blockRegex = new RegExp(
		`\\[\\[env\\.${envName}\\.d1_databases\\]\\][\\s\\S]*?(?=\\n\\[|$)`,
		"g",
	);
	for (const match of toml.matchAll(blockRegex)) {
		blocks.push(match[0]);
	}

	return blocks.map((block) => {
		const bindingMatch = block.match(/\bbinding\s*=\s*"([^"]+)"/);
		const idMatch = block.match(/\bdatabase_id\s*=\s*"([^"]+)"/);
		const nameMatch = block.match(/\bdatabase_name\s*=\s*"([^"]+)"/);
		return {
			binding: bindingMatch?.[1] ?? "UNKNOWN",
			databaseId: idMatch?.[1] ?? "",
			databaseName: nameMatch?.[1] ?? "",
		};
	});
}

export function validateD1Databases(toml: string, envName: EnvName) {
	const errors: string[] = [];
	const warnings: string[] = [];
	const databases = collectD1Databases(toml, envName);
	if (databases.length === 0) {
		const message = "No D1 database bindings configured.";
		if (envName === "production") {
			errors.push(message);
		} else {
			warnings.push(message);
		}
	}
	for (const { binding, databaseId, databaseName } of databases) {
		if (!databaseId || D1_PLACEHOLDER_PATTERN.test(databaseId)) {
			const label = databaseName ? `${binding} (${databaseName})` : binding;
			const message = `D1 database "${label}" has placeholder id "${databaseId}".`;
			if (envName === "production") {
				errors.push(message);
			} else {
				warnings.push(message);
			}
		}
	}
	return { errors, warnings };
}

// Updates (or inserts) env.<name>.vars entries in wrangler.toml.
export function updateTomlEnvVars(
	content: string,
	envName: EnvName,
	vars: Record<string, string>,
): string {
	const lines = content.split(/\r?\n/);
	const header = `[env.${envName}.vars]`;
	const startIndex = lines.findIndex((line) => line.trim() === header);
	if (startIndex === -1) {
		lines.push("", header);
		for (const [key, value] of Object.entries(vars)) {
			lines.push(`${key} = "${value}"`);
		}
		return lines.join("\n");
	}

	let endIndex = lines.length;
	for (let i = startIndex + 1; i < lines.length; i += 1) {
		const line = lines[i] ?? "";
		if (/^\s*\[/.test(line)) {
			endIndex = i;
			break;
		}
	}

	const keyLineIndex = new Map<string, number>();
	for (let i = startIndex + 1; i < endIndex; i += 1) {
		const line = lines[i] ?? "";
		const match = line.match(/^\s*([A-Z0-9_]+)\s*=/);
		const key = match?.[1];
		if (key) {
			keyLineIndex.set(key, i);
		}
	}

	for (const [key, value] of Object.entries(vars)) {
		const line = `${key} = "${value}"`;
		const existingIndex = keyLineIndex.get(key);
		if (typeof existingIndex === "number") {
			lines[existingIndex] = line;
		} else {
			lines.splice(endIndex, 0, line);
			endIndex += 1;
		}
	}

	return lines.join("\n");
}

export function removeTomlSection(content: string, header: string): string {
	const lines = content.split(/\r?\n/);
	const startIndex = lines.findIndex((line) => line.trim() === header);
	if (startIndex === -1) {
		return content;
	}

	let endIndex = lines.length;
	for (let i = startIndex + 1; i < lines.length; i += 1) {
		const line = lines[i] ?? "";
		if (/^\s*\[/.test(line)) {
			endIndex = i;
			break;
		}
	}

	lines.splice(startIndex, endIndex - startIndex);
	while ((lines[startIndex] ?? "") === "") {
		lines.splice(startIndex, 1);
	}

	return lines.join("\n");
}

export function updateWranglerConfig(
	configPath: string,
	envName: EnvName,
	vars: Record<string, string | undefined>,
): void {
	const raw = readFileSync(configPath, "utf8");
	const updated = updateTomlEnvVars(raw, envName, compactVars(vars));
	if (updated !== raw) {
		writeFileSync(configPath, updated, "utf8");
	}
}
