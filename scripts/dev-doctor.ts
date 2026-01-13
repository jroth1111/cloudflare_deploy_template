import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { getArgValue } from "./cli.js";
import { loadTemplateConfig, resolveRuntimeConfig } from "./config.js";
import { readDevVarsWithSources } from "./env.js";
import { logger } from "./logger.js";
import { ENV_NAMES, type EnvName } from "./types.js";
import { SECRET_PLACEHOLDER_PATTERN } from "./secrets.js";
import { validateD1Databases, validateKvNamespaces } from "./validation.js";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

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
	getArgValue("--env") ?? process.env.DEPLOY_ENV ?? "development";
const envName = resolveEnvName(rawEnvName);
const deployConfigPath =
	getArgValue("--deploy-config") ?? process.env.DEPLOY_CONFIG ?? null;
const baseConfig = await loadTemplateConfig(rootDir, deployConfigPath);
const runtimeConfig = resolveRuntimeConfig(baseConfig, { ...process.env });

const apiConfigPath = path.isAbsolute(runtimeConfig.apiConfigPath)
	? runtimeConfig.apiConfigPath
	: path.join(rootDir, runtimeConfig.apiConfigPath);

const devVarsPath = path.join(rootDir, ".dev.vars");
const devVars = readDevVarsWithSources(devVarsPath);

const warnings: string[] = [];
const errors: string[] = [];

if (!devVars.hasFile && !devVars.devVarsText) {
	warnings.push("Missing .dev.vars and DEV_VARS is empty.");
}

const urlVars = runtimeConfig.urlVars;
const requiredUrls = [
	urlVars.appUrl,
	urlVars.apiUrl,
	urlVars.corsOrigin,
	urlVars.webBuildApiUrl,
];
const requiredSecrets = runtimeConfig.requiredSecrets;

const envShape: Record<string, z.ZodTypeAny> = {};
const urlSchema = z.string().url();
const secretSchema = z
	.string()
	.min(1)
	.refine((value) => !SECRET_PLACEHOLDER_PATTERN.test(value), {
		message: "placeholder value",
	});

for (const key of requiredUrls) {
	envShape[key] = urlSchema;
}
for (const key of requiredSecrets) {
	envShape[key] = secretSchema;
}
envShape.APP_ENV = z.enum(["development", "production"]).optional();

const envSchema = z.object(envShape).passthrough();
const envResult = envSchema.safeParse(devVars.env);
if (!envResult.success) {
	for (const issue of envResult.error.issues) {
		const pathLabel = issue.path.length ? issue.path.join(".") : "env";
		errors.push(`${pathLabel}: ${issue.message}`);
	}
}

const envAppEnv = devVars.env.APP_ENV;
if (envAppEnv && envAppEnv !== envName) {
	warnings.push(`APP_ENV=${envAppEnv} does not match --env ${envName}.`);
}

try {
	const rawConfig = readFileSync(apiConfigPath, "utf8");
	const { errors: kvErrors, warnings: kvWarnings } = validateKvNamespaces(
		rawConfig,
		envName,
	);
	const { errors: d1Errors, warnings: d1Warnings } = validateD1Databases(
		rawConfig,
		envName,
	);
	warnings.push(...kvWarnings, ...d1Warnings);
	if (envName === "production") {
		errors.push(...kvErrors, ...d1Errors);
	} else {
		warnings.push(...kvErrors, ...d1Errors);
	}
} catch (error) {
	warnings.push(
		`Unable to read ${apiConfigPath}: ${error instanceof Error ? error.message : error}`,
	);
}

const toolChecks = [
	{ name: "wrangler", args: ["--version"] },
	{ name: "bun", args: ["--version"] },
];
for (const tool of toolChecks) {
	const result = spawnSync(tool.name, tool.args, { stdio: "ignore" });
	if (result.status !== 0) {
		warnings.push(`Missing or unusable ${tool.name}.`);
	}
}

if (warnings.length) {
	logger.warn("\nWarnings:");
	for (const warning of warnings) {
		logger.warn(`- ${warning}`);
	}
}

if (errors.length) {
	logger.error("\nErrors:");
	for (const error of errors) {
		logger.error(`- ${error}`);
	}
	process.exit(1);
}

logger.info("\nDev doctor checks complete.");
