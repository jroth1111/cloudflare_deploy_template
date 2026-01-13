import { randomBytes } from "node:crypto";
import type { DeployError, EnvName } from "./types.js";

export const DEV_VALUE_PATTERN =
	/localhost|127\.0\.0\.1|::1|\.local$|^192\.168\.|^10\.|^172\.(1[6-9]|2[0-9]|3[0-1])\./;

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

export function toDeployError(message: string, details: string): DeployError {
	const error = new Error(message) as DeployError;
	error.details = details;
	return error;
}

export function getErrorDetails(error: unknown): string {
	if (!error) {
		return "";
	}
	if (typeof error === "string") {
		return error;
	}
	if (error instanceof Error) {
		return (error as DeployError).details ?? error.message;
	}
	if (isRecord(error) && typeof error.details === "string") {
		return error.details;
	}
	return String(error);
}

export function parseCsv(value: string | undefined): string[] | null {
	if (!value) {
		return null;
	}
	const items = value
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
	return items.length ? items : null;
}

export function parseKeyValueCsv(value: string | undefined): Record<string, string> {
	if (!value) {
		return {};
	}
	const entries = value
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean)
		.map((entry) => {
			const [key, ...rest] = entry.split("=");
			if (!key) {
				return null;
			}
			return [key.trim(), rest.join("=").trim()];
		})
		.filter((entry): entry is [string, string] => Boolean(entry));
	return Object.fromEntries(entries);
}

export function compactVars(
	vars: Record<string, string | undefined>,
): Record<string, string> {
	const result: Record<string, string> = {};
	for (const [key, value] of Object.entries(vars)) {
		if (typeof value === "string") {
			result[key] = value;
		}
	}
	return result;
}

export function normalizeUrl(value: unknown): string | null {
	if (typeof value !== "string") {
		return null;
	}
	let candidate = value.trim();
	if (!candidate) {
		return null;
	}
	if (candidate.includes("*")) {
		const [first] = candidate.split("*");
		candidate = first ?? "";
	}
	candidate = candidate.replace(/\/+$/, "");
	if (!candidate) {
		return null;
	}
	if (!candidate.includes("://")) {
		candidate = `https://${candidate}`;
	}
	try {
		const url = new URL(candidate);
		if (!url.host) {
			return null;
		}
		return url.origin;
	} catch {
		return null;
	}
}

export function isDevValue(value: unknown): boolean {
	if (typeof value !== "string") {
		return false;
	}
	return DEV_VALUE_PATTERN.test(value);
}

export function sanitizeUrl(
	value: unknown,
	envName: EnvName,
	placeholderUrls: Set<string>,
): string | null {
	const normalized = normalizeUrl(value);
	if (!normalized) {
		return null;
	}
	if (placeholderUrls.has(normalized)) {
		return null;
	}
	if (envName === "production" && isDevValue(normalized)) {
		return null;
	}
	return normalized;
}

export function getProvidedUrl(
	rawValue: unknown,
	envName: EnvName,
	label: string,
	placeholderUrls: Set<string>,
): string | null {
	if (rawValue === undefined || rawValue === null || rawValue === "") {
		return null;
	}
	const sanitized = sanitizeUrl(rawValue, envName, placeholderUrls);
	if (!sanitized) {
		throw new Error(`${label} is invalid for ${envName}: ${rawValue}`);
	}
	return sanitized;
}

export function generateSecret() {
	return randomBytes(32).toString("base64");
}

export function parseJsonLines(output: string): unknown[] {
	const lines = output
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
	const objects = [];
	for (const line of lines) {
		try {
			objects.push(JSON.parse(line));
		} catch {
			// Ignore non-JSON output.
		}
	}
	return objects;
}

// Parses output from `wrangler secret list` (JSON or text).
export function parseSecretList(output: string): string[] {
	const trimmed = output.trim();
	if (!trimmed) {
		return [];
	}
	try {
		const parsed: unknown = JSON.parse(trimmed);
		const record = isRecord(parsed) ? parsed : null;
		const list = Array.isArray(parsed)
			? parsed
			: record && Array.isArray(record.result)
				? record.result
				: record && Array.isArray(record.secrets)
					? record.secrets
					: record && Array.isArray(record.items)
						? record.items
						: null;
		if (list) {
			return list.flatMap((entry) => {
				if (typeof entry === "string") {
					return [entry];
				}
				if (
					entry &&
					typeof entry === "object" &&
					typeof entry.name === "string"
				) {
					return [entry.name];
				}
				return [];
			});
		}
	} catch {
		// Ignore JSON parse errors; fall back to line parsing.
	}
	return trimmed
		.split(/\r?\n/)
		.map((line) => line.trim().replace(/^[-*]\s*/, ""))
		.filter((line) => /^[A-Z0-9_]+$/.test(line));
}

// Extracts a deployment URL from Wrangler JSON payloads.
export function extractUrlFromObject(obj: unknown): string | null {
	if (!isRecord(obj)) {
		return null;
	}
	const directUrl = normalizeUrl(obj.url);
	if (directUrl) {
		return directUrl;
	}
	const deployment = isRecord(obj.deployment) ? obj.deployment : null;
	const deploymentUrl = normalizeUrl(deployment?.url);
	if (deploymentUrl) {
		return deploymentUrl;
	}
	const workersDev = isRecord(obj.workers_dev) ? obj.workers_dev : null;
	const workersDevUrl = normalizeUrl(workersDev?.url);
	if (workersDevUrl) {
		return workersDevUrl;
	}
	const workersDevDirect = normalizeUrl(obj.workers_dev);
	if (workersDevDirect) {
		return workersDevDirect;
	}
	if (Array.isArray(obj.targets)) {
		for (const target of obj.targets) {
			const targetUrl = normalizeUrl(
				isRecord(target) ? target.url : undefined,
			);
			if (targetUrl) {
				return targetUrl;
			}
		}
	}
	if (Array.isArray(obj.routes)) {
		for (const route of obj.routes) {
			const routeUrl = normalizeUrl(route);
			if (routeUrl) {
				return routeUrl;
			}
		}
	}
	return null;
}

// Extracts deployment URLs from JSON, JSON lines, or plain text fallbacks.
export function extractUrl(output: string): string | null {
	const trimmed = output.trim();
	if (!trimmed) {
		return null;
	}

	try {
		const parsed = JSON.parse(trimmed);
		if (Array.isArray(parsed)) {
			for (let i = parsed.length - 1; i >= 0; i -= 1) {
				const url = extractUrlFromObject(parsed[i]);
				if (url) {
					return url;
				}
			}
		} else {
			const url = extractUrlFromObject(parsed);
			if (url) {
				return url;
			}
		}
	} catch {
		// Ignore; fall back to JSON lines parsing.
	}

	const objects = parseJsonLines(output);
	for (let i = objects.length - 1; i >= 0; i -= 1) {
		const url = extractUrlFromObject(objects[i]);
		if (url) {
			return url;
		}
	}

	const matches = trimmed.match(/https?:\/\/[^\s"'`]+/g);
	if (matches) {
		for (let i = matches.length - 1; i >= 0; i -= 1) {
			const url = normalizeUrl(matches[i]);
			if (url) {
				return url;
			}
		}
	}

	return null;
}
