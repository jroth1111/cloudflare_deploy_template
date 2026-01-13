import { spawnSync } from "node:child_process";
import type { EnvMap, EnvName, SpawnOptions, SpawnResult } from "./types.js";
import { parseSecretList, toDeployError } from "./utils.js";

export class WranglerClient {
	private rootDir: string;
	private envName: EnvName;
	private env: EnvMap;

	constructor(rootDir: string, envName: EnvName, env: EnvMap) {
		this.rootDir = rootDir;
		this.envName = envName;
		this.env = env;
	}

	run(command: string, args: string[], options: SpawnOptions = {}): SpawnResult {
		const result = spawnSync(command, args, options);
		if (result.status !== 0) {
			throw new Error(`${command} ${args.join(" ")} failed.`);
		}
		return result;
	}

	deploy(args: string[], options: SpawnOptions = {}): string {
		const jsonArgs = [...args, "--json"];
		const emitOutput = (result: SpawnResult) => {
			if (result.stdout) {
				process.stdout.write(result.stdout);
			}
			if (result.stderr) {
				process.stderr.write(result.stderr);
			}
		};
		const result = spawnSync("wrangler", jsonArgs, {
			...options,
			encoding: "utf8",
			stdio: ["inherit", "pipe", "pipe"],
		});
		if (result.status === 0) {
			emitOutput(result);
			return String(result.stdout ?? "");
		}
		const combined = `${String(result.stdout ?? "")}\n${String(result.stderr ?? "")}`;
		if (!combined.includes("Unknown argument: json")) {
			emitOutput(result);
			throw toDeployError(`wrangler ${jsonArgs.join(" ")} failed.`, combined);
		}
		const fallback = spawnSync("wrangler", args, {
			...options,
			encoding: "utf8",
			stdio: ["inherit", "pipe", "pipe"],
		});
		if (fallback.status !== 0) {
			emitOutput(fallback);
			throw toDeployError(
				`wrangler ${args.join(" ")} failed.`,
				`${String(fallback.stdout ?? "")}\n${String(fallback.stderr ?? "")}`,
			);
		}
		emitOutput(fallback);
		return String(fallback.stdout ?? "");
	}

	list(args: string[], options: SpawnOptions = {}): SpawnResult {
		const formatArgs = [...args, "--format", "json"];
		const result = spawnSync("wrangler", formatArgs, {
			...options,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
		});
		if (result.status === 0) {
			return result;
		}
		const fallback = spawnSync("wrangler", [...args, "--json"], {
			...options,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
		});
		if (fallback.status === 0) {
			return fallback;
		}
		return result;
	}

	getLatestVersionId(configPath: string): string | null {
		const result = this.list(
			["versions", "list", "--config", configPath, "--env", this.envName],
			{ cwd: this.rootDir, env: this.env },
		);
		if (result.status !== 0) {
			return null;
		}
		try {
			const parsed = JSON.parse(String(result.stdout ?? "[]"));
			if (Array.isArray(parsed) && parsed.length > 0) {
				const latest = parsed[0];
				return (
					latest?.id ??
					latest?.version_id ??
					latest?.versionId ??
					latest?.metadata?.id ??
					null
				);
			}
		} catch {
			return null;
		}
		return null;
	}

	rollback(configPath: string, versionId: string | null, label: string): boolean {
		if (!versionId) {
			return false;
		}
		const result = spawnSync(
			"wrangler",
			[
				"rollback",
				versionId,
				"--config",
				configPath,
				"--env",
				this.envName,
				"--yes",
				"--message",
				`Rollback: ${label}`,
			],
			{ cwd: this.rootDir, env: this.env, stdio: ["ignore", "inherit", "inherit"] },
		);
		return result.status === 0;
	}

	listSecrets(configPath: string): string[] {
		const result = this.list(
			["secret", "list", "--env", this.envName, "--config", configPath],
			{ cwd: this.rootDir, env: this.env },
		);
		if (result.status === 0) {
			return parseSecretList(String(result.stdout ?? ""));
		}
		const fallback = spawnSync(
			"wrangler",
			["secret", "list", "--env", this.envName, "--config", configPath],
			{ cwd: this.rootDir, env: this.env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
		);
		if (fallback.status !== 0) {
			throw new Error("Failed to list secrets. Check Wrangler auth and config.");
		}
		return parseSecretList(String(fallback.stdout ?? ""));
	}

	putSecret(configPath: string, key: string, value: string): void {
		const result = spawnSync(
			"wrangler",
			["secret", "put", key, "--env", this.envName, "--config", configPath],
			{
				input: `${value}\n`,
				stdio: ["pipe", "inherit", "inherit"],
				env: this.env,
				cwd: this.rootDir,
			},
		);
		if (result.status !== 0) {
			throw new Error(`wrangler secret put ${key} failed.`);
		}
	}

	putSecretsBulk(configPath: string, secrets: Record<string, string>): boolean {
		const result = spawnSync(
			"wrangler",
			["secret", "bulk", "--env", this.envName, "--config", configPath],
			{
				input: JSON.stringify(secrets),
				stdio: ["pipe", "inherit", "inherit"],
				env: this.env,
				cwd: this.rootDir,
			},
		);
		return result.status === 0;
	}

	applyMigrations(
		configPath: string,
		target: string,
		cwd: string,
		useRemote: boolean,
	): void {
		this.run(
			"wrangler",
			[
				"d1",
				"migrations",
				"apply",
				target,
				"--config",
				configPath,
				"--env",
				this.envName,
				...(useRemote ? ["--remote"] : []),
			],
			{ cwd, env: this.env, stdio: "inherit" },
		);
	}
}
