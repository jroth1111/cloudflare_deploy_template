import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

export type DevVarsWithSources = {
	env: Record<string, string | undefined>;
	fileEnv: Record<string, string>;
	devVarsEnv: Record<string, string>;
	devVarsText: string;
	hasFile: boolean;
};

export function readDevVarsWithSources(basePath: string): DevVarsWithSources {
	const resolvedBasePath = path.isAbsolute(basePath)
		? basePath
		: path.resolve(process.cwd(), basePath);
	const hasFile = existsSync(resolvedBasePath);
	const fileEnv = hasFile
		? dotenv.parse(readFileSync(resolvedBasePath, "utf8"))
		: {};
	const devVarsText = process.env.DEV_VARS ?? "";
	const devVarsEnv = devVarsText ? dotenv.parse(devVarsText) : {};
	const env: Record<string, string | undefined> = {
		...fileEnv,
		...devVarsEnv,
		...process.env,
	};

	return { env, fileEnv, devVarsEnv, devVarsText, hasFile };
}

export function readDevVars(basePath: string): Record<string, string | undefined> {
	return readDevVarsWithSources(basePath).env;
}
