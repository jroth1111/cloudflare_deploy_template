import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseCsv } from "./utils.js";
import type { EnvMap, RuntimeConfig, TemplateConfig } from "./types.js";

export const DEFAULT_CONFIG: TemplateConfig = {
	apiConfigPath: "wrangler.toml",
	webConfigPath: path.join("apps", "web", "wrangler.jsonc"),
	webBuild: {
		command: "bun",
		args: ["run", "build"],
		cwd: path.join("apps", "web"),
	},
	migrationsDir: path.join("packages", "db", "src", "migrations"),
	migrationsCwd: path.join("packages", "db", "src"),
	urlVars: {
		appUrl: "APP_URL",
		apiUrl: "API_URL",
		corsOrigin: "CORS_ORIGIN",
		webBuildApiUrl: "VITE_API_URL",
	},
	requiredSecrets: ["APP_SECRET"],
	autoSecrets: ["APP_SECRET"],
	extraApiVars: (envName, _env) => ({ APP_ENV: envName }),
};

function mergeConfig(
	base: TemplateConfig,
	override: Partial<TemplateConfig>,
): TemplateConfig {
	return {
		...base,
		...override,
		webBuild: { ...base.webBuild, ...override.webBuild },
		urlVars: { ...base.urlVars, ...override.urlVars },
		requiredSecrets: override.requiredSecrets ?? base.requiredSecrets,
		autoSecrets: override.autoSecrets ?? base.autoSecrets,
		extraApiVars: override.extraApiVars ?? base.extraApiVars,
	};
}

async function loadConfigFile(
	rootDir: string,
	explicitPath?: string | null,
): Promise<Partial<TemplateConfig> | null> {
	const candidates = [
		explicitPath,
		"deploy.config.ts",
		"deploy.config.js",
		"deploy.config.json",
	].filter(Boolean) as string[];

	for (const candidate of candidates) {
		const resolved = path.isAbsolute(candidate)
			? candidate
			: path.join(rootDir, candidate);
		if (!existsSync(resolved)) {
			continue;
		}
		if (resolved.endsWith(".json")) {
			const raw = readFileSync(resolved, "utf8");
			return JSON.parse(raw) as Partial<TemplateConfig>;
		}
		const moduleUrl = pathToFileURL(resolved).href;
		const mod = (await import(moduleUrl)) as { default?: unknown };
		if (mod.default && typeof mod.default === "object") {
			return mod.default as Partial<TemplateConfig>;
		}
		throw new Error(`Invalid deploy config export at ${resolved}.`);
	}

	return null;
}

export async function loadTemplateConfig(
	rootDir: string,
	explicitPath?: string | null,
): Promise<TemplateConfig> {
	const userConfig = await loadConfigFile(rootDir, explicitPath);
	if (!userConfig) {
		return DEFAULT_CONFIG;
	}
	return mergeConfig(DEFAULT_CONFIG, userConfig);
}

export function resolveRuntimeConfig(
	baseConfig: TemplateConfig,
	env: EnvMap,
): RuntimeConfig {
	const placeholderUrls = new Set(
		parseCsv(env.DEPLOY_PLACEHOLDER_URLS) ?? ["https://example.invalid"],
	);

	return {
		...baseConfig,
		apiConfigPath: env.DEPLOY_API_CONFIG ?? baseConfig.apiConfigPath,
		webConfigPath: env.DEPLOY_WEB_CONFIG ?? baseConfig.webConfigPath,
		migrationsDir: env.DEPLOY_MIGRATIONS_DIR ?? baseConfig.migrationsDir,
		migrationsCwd: env.DEPLOY_MIGRATIONS_CWD ?? baseConfig.migrationsCwd,
		placeholderUrls,
		urlVars: {
			appUrl: env.DEPLOY_APP_URL_VAR ?? baseConfig.urlVars.appUrl,
			apiUrl: env.DEPLOY_API_URL_VAR ?? baseConfig.urlVars.apiUrl,
			corsOrigin:
				env.DEPLOY_CORS_ORIGIN_VAR ?? baseConfig.urlVars.corsOrigin,
			webBuildApiUrl:
				env.DEPLOY_WEB_API_VAR ?? baseConfig.urlVars.webBuildApiUrl,
		},
		webBuild: {
			command: env.DEPLOY_WEB_BUILD_CMD ?? baseConfig.webBuild.command,
			args: parseCsv(env.DEPLOY_WEB_BUILD_ARGS) ?? baseConfig.webBuild.args,
			cwd: env.DEPLOY_WEB_BUILD_CWD ?? baseConfig.webBuild.cwd,
		},
		requiredSecrets:
			parseCsv(env.DEPLOY_REQUIRED_SECRETS) ?? baseConfig.requiredSecrets,
		autoSecrets: parseCsv(env.DEPLOY_AUTO_SECRETS) ?? baseConfig.autoSecrets,
	};
}
