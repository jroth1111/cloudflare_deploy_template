import type { TemplateConfig } from "./scripts/types.js";

const config: TemplateConfig = {
	apiConfigPath: "wrangler.toml",
	webConfigPath: "apps/web/wrangler.jsonc",
	webBuild: {
		command: "bun",
		args: ["run", "build"],
		cwd: "apps/web",
	},
	migrationsDir: "packages/db/src/migrations",
	migrationsCwd: "packages/db/src",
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

export default config;
