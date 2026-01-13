import { spawnSync, type SpawnSyncOptions } from "node:child_process";

export const ENV_NAMES = ["development", "production"] as const;
export type EnvName = (typeof ENV_NAMES)[number];

export type EnvMap = Record<string, string | undefined>;

export type DeployError = Error & { details?: string };

export type SpawnOptions = SpawnSyncOptions;
export type SpawnResult = ReturnType<typeof spawnSync>;

export type KvNamespace = { binding: string; id: string };
export type D1Database = {
	binding: string;
	databaseId: string;
	databaseName: string;
};

export type WebBuildConfig = {
	command: string;
	args: string[];
	cwd: string;
};

export type UrlVars = {
	appUrl: string;
	apiUrl: string;
	corsOrigin: string;
	webBuildApiUrl: string;
};

export type TemplateConfig = {
	apiConfigPath: string;
	webConfigPath: string;
	webBuild: WebBuildConfig;
	migrationsDir: string;
	migrationsCwd: string;
	urlVars: UrlVars;
	requiredSecrets: string[];
	autoSecrets: string[];
	extraApiVars: (envName: EnvName, env: EnvMap) => Record<string, string | undefined>;
};

export type RuntimeConfig = TemplateConfig & {
	placeholderUrls: Set<string>;
};
