import path from "node:path";
import { fileURLToPath } from "node:url";
import { getArgValue, hasFlag } from "./cli.js";
import { loadTemplateConfig, resolveRuntimeConfig } from "./config.js";
import { logger } from "./logger.js";
import { ENV_NAMES, type EnvName } from "./types.js";
import { collectD1Databases, collectKvNamespaces } from "./validation.js";
import { WranglerClient } from "./wrangler.js";
import { readFileSync } from "node:fs";

const rootDir = path.resolve(
	fileURLToPath(new URL("..", import.meta.url).toString()),
);

function resolveEnvName(rawEnvName: string): EnvName {
	const normalized = rawEnvName === "dev" ? "development" : rawEnvName;
	if (!ENV_NAMES.includes(normalized as EnvName)) {
		throw new Error(
			`Unsupported env "${rawEnvName}". Use --env development or --env production.`,
		);
	}
	return normalized as EnvName;
}

const rawEnvName =
	getArgValue("--env") ?? process.env.DEPLOY_ENV ?? "production";
const envName = resolveEnvName(rawEnvName);
const deployConfigPath =
	getArgValue("--deploy-config") ?? process.env.DEPLOY_CONFIG ?? null;
const baseConfig = await loadTemplateConfig(rootDir, deployConfigPath);
const runtimeConfig = resolveRuntimeConfig(baseConfig, { ...process.env });

const apiConfig =
	getArgValue("--config") ??
	process.env.DEPLOY_API_CONFIG ??
	runtimeConfig.apiConfigPath;
const apiConfigPath = path.isAbsolute(apiConfig)
	? apiConfig
	: path.join(rootDir, apiConfig);

const rawConfig = readFileSync(apiConfigPath, "utf8");
const d1s = collectD1Databases(rawConfig, envName);
const kvs = collectKvNamespaces(rawConfig, envName);

const dbBinding = getArgValue("--db-binding") ?? d1s[0]?.binding ?? null;
const dbName =
	getArgValue("--db-name") ??
	d1s.find((db) => db.binding === dbBinding)?.databaseName ??
	null;

const kvBinding = getArgValue("--kv-binding") ?? kvs[0]?.binding ?? null;
const kvName =
	getArgValue("--kv-name") ??
	(kvBinding ? `${kvBinding.toLowerCase()}-${envName}` : null);
const kvPreviewName =
	getArgValue("--kv-preview-name") ??
	(kvName ? `${kvName}-preview` : null);
const skipPreview = hasFlag("--skip-preview");

const client = new WranglerClient(rootDir, envName, { ...process.env });

if (dbBinding && dbName) {
	logger.info("Creating D1 database...");
	logger.info(`- name: ${dbName}`);
	logger.info(`- binding: ${dbBinding}`);
	client.run(
		"wrangler",
		[
			"d1",
			"create",
			dbName,
			"--config",
			apiConfigPath,
			"--env",
			envName,
			"--binding",
			dbBinding,
			"--update-config",
		],
		{ cwd: rootDir, stdio: "inherit" },
	);
} else {
	logger.warn(
		"Skipping D1 create: missing binding or database name. Provide --db-binding/--db-name.",
	);
}

if (kvBinding && kvName) {
	logger.info("Creating KV namespace...");
	logger.info(`- name: ${kvName}`);
	logger.info(`- binding: ${kvBinding}`);
	client.run(
		"wrangler",
		[
			"kv",
			"namespace",
			"create",
			kvName,
			"--config",
			apiConfigPath,
			"--env",
			envName,
			"--binding",
			kvBinding,
			"--update-config",
		],
		{ cwd: rootDir, stdio: "inherit" },
	);

	if (!skipPreview && kvPreviewName) {
		logger.info("Creating KV preview namespace...");
		logger.info(`- name: ${kvPreviewName}`);
		logger.info(`- binding: ${kvBinding}`);
		client.run(
			"wrangler",
			[
				"kv",
				"namespace",
				"create",
				kvPreviewName,
				"--preview",
				"--config",
				apiConfigPath,
				"--env",
				envName,
				"--binding",
				kvBinding,
				"--update-config",
			],
			{ cwd: rootDir, stdio: "inherit" },
		);
	}
} else {
	logger.warn(
		"Skipping KV create: missing binding or namespace name. Provide --kv-binding/--kv-name.",
	);
}

logger.info("Bootstrap complete.");
